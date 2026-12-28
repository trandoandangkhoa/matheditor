// Answers of one attempt: written to local storage first, then sent (design 10.22, 12.12).
// No React, no fetch, no IndexedDB here: all of it is injected, so the rules run under `node --test`.

export type Answer = Record<string, unknown> | null;
export type SaveStatus = "LOCAL_ONLY" | "SYNCING" | "SAVED" | "REJECTED";
export type Entry = {
  attemptId: string; itemId: string; revision: number; answer: Answer; flagged: boolean;
  status: SaveStatus; errorCode?: string;
};
export type ServerAnswer = { attempt_item_id: string; answer: Answer; saved_revision: number; is_flagged?: boolean };
export type SaveBody = { client_revision: number; answer: Answer; is_flagged: boolean };
export type SaveReply = { saved_revision: number; server_now?: string; deadline_at?: string };
export type SubmitRequest = {
  attemptId: string; key: string;
  body: { final_answers: (SaveBody & { attempt_item_id: string })[]; client_submitted_at: string };
};

export type Store = {
  load(attemptId: string): Promise<Entry[]>;
  put(entry: Entry): Promise<void>;
  getSubmit(attemptId: string): Promise<SubmitRequest | undefined>;
  putSubmit(request: SubmitRequest): Promise<void>;
  dropSubmit(attemptId: string): Promise<void>;
  clear(attemptId: string): Promise<void>;
};
export type Transport = {
  save(itemId: string, body: SaveBody): Promise<SaveReply>;
  submit<T>(key: string, body: SubmitRequest["body"]): Promise<T>;
};
export type Env = {
  /** Runs fn after ms; returns a cancel function. */
  later(fn: () => void, ms: number): () => void;
  random(): number;
  /** Server time, for client_submitted_at. */
  now(): number;
  uuid(): string;
};

/** The attempt no longer accepts writes from this tab: stop sending, keep every local answer. */
const HALT = ["ATTEMPT_DEADLINE_PASSED", "ATTEMPT_SESSION_REPLACED", "ATTEMPT_ALREADY_SUBMITTED"];
/** The server will not take this value however often it is sent. */
const REJECT = [400, 403, 404, 413, 422];
export const MAX_BACKOFF_MS = 30_000;

type Problem = { status?: number; code?: string; body?: Record<string, unknown> };

export class AttemptQueue {
  readonly entries = new Map<string, Entry>();
  halted: string | null = null;
  /** True when local storage refused a write: answers then live only as long as the tab. */
  storageBroken = false;
  /** True while the last send failed for a reason that will pass. */
  retrying = false;
  lastSavedAt: number | null = null;

  private attemptId: string;
  private store: Store;
  private transport: Transport;
  private env: Env;
  private debounceMs: number;
  private onChange: () => void;
  private waiting = new Map<string, () => void>();
  private cancelRetry: (() => void) | null = null;
  private failures = 0;
  private sending: Promise<void> | null = null;
  private frozen = false;
  private closed = false;

  constructor(options: { attemptId: string; store: Store; transport: Transport; env: Env; debounceMs?: number; onChange?: () => void }) {
    this.attemptId = options.attemptId;
    this.store = options.store;
    this.transport = options.transport;
    this.env = options.env;
    this.debounceMs = options.debounceMs ?? 2000;
    this.onChange = options.onChange ?? (() => {});
  }

  get unsynced() {
    return [...this.entries.values()].filter((e) => e.status !== "SAVED");
  }

  /** Merges what the server holds with what this browser kept. Local wins only with a higher revision. */
  async load(saved: ServerAnswer[], locked: ReadonlySet<string> = new Set()) {
    let local: Entry[] = [];
    try {
      local = await this.store.load(this.attemptId);
    } catch {
      this.storageBroken = true;
    }
    this.entries.clear();
    for (const s of saved)
      this.entries.set(s.attempt_item_id, {
        attemptId: this.attemptId, itemId: s.attempt_item_id, revision: s.saved_revision, answer: s.answer,
        flagged: !!s.is_flagged, status: "SAVED",
      });
    for (const entry of local) {
      if (locked.has(entry.itemId)) continue;
      const server = this.entries.get(entry.itemId);
      // Whatever it said before the reload (SYNCING included), it is not on the server yet.
      if (entry.revision > (server?.revision ?? 0)) this.entries.set(entry.itemId, { ...entry, status: "LOCAL_ONLY", errorCode: undefined });
    }
    this.onChange();
    void this.drain();
  }

  async change(itemId: string, next: { answer?: Answer; flagged?: boolean }) {
    if (this.frozen || this.halted) return;
    const old = this.entries.get(itemId);
    const entry: Entry = {
      attemptId: this.attemptId, itemId,
      revision: (old?.revision ?? 0) + 1,
      answer: next.answer !== undefined ? next.answer : (old?.answer ?? null),
      flagged: next.flagged ?? old?.flagged ?? false,
      status: "LOCAL_ONLY",
    };
    this.entries.set(itemId, entry);
    this.waiting.get(itemId)?.();
    // Held until the local write is done, then for the debounce.
    this.waiting.set(itemId, () => {});
    this.onChange();
    await this.keep(entry);
    if (this.entries.get(itemId) !== entry || this.frozen || this.closed) return;
    this.waiting.set(itemId, this.env.later(() => {
      this.waiting.delete(itemId);
      void this.drain();
    }, this.debounceMs));
  }

  /** "Lưu" button, "back online", "try again": send now, skipping debounce and backoff. */
  flush() {
    this.failures = 0;
    this.cancelRetry?.();
    this.cancelRetry = null;
    this.release();
    return this.drain();
  }

  /** Takes what the server holds for questions that were checked: nothing newer on this device can be sent. */
  async settle(saved: ServerAnswer[]) {
    for (const s of saved) {
      this.waiting.get(s.attempt_item_id)?.();
      this.waiting.delete(s.attempt_item_id);
      await this.set({
        attemptId: this.attemptId, itemId: s.attempt_item_id, revision: s.saved_revision, answer: s.answer,
        flagged: !!s.is_flagged, status: "SAVED",
      });
    }
  }

  private release() {
    for (const cancel of this.waiting.values()) cancel();
    this.waiting.clear();
  }

  private async keep(entry: Entry) {
    try {
      await this.store.put(entry);
    } catch {
      this.storageBroken = true;
      this.onChange();
    }
  }

  private set(entry: Entry) {
    this.entries.set(entry.itemId, entry);
    this.onChange();
    return this.keep(entry);
  }

  /** One request at a time, so an item never has two saves in flight. */
  private drain(): Promise<void> {
    this.sending ??= this.run().finally(() => {
      this.sending = null;
    });
    return this.sending;
  }

  private async run() {
    while (!this.halted && !this.frozen && !this.closed && !this.cancelRetry) {
      const entry = [...this.entries.values()].find((e) => e.status === "LOCAL_ONLY" && !this.waiting.has(e.itemId));
      if (!entry) return;
      await this.send(entry);
    }
  }

  private async send(entry: Entry) {
    const sent = entry.revision;
    await this.set({ ...entry, status: "SYNCING" });
    // Edited while the status was being written: that edit is already queued.
    if (this.entries.get(entry.itemId)!.revision !== sent) return;
    try {
      const reply = await this.transport.save(entry.itemId, { client_revision: sent, answer: entry.answer, is_flagged: entry.flagged });
      this.failures = 0;
      this.retrying = false;
      this.lastSavedAt = this.env.now();
      const current = this.entries.get(entry.itemId)!;
      // An acknowledgement of revision N says nothing about N+1.
      if (current.revision === sent) await this.set({ ...current, status: "SAVED", revision: Math.max(sent, reply.saved_revision) });
      else this.onChange();
    } catch (error) {
      await this.failed(entry.itemId, sent, error as Problem);
    }
  }

  private async failed(itemId: string, sent: number, problem: Problem) {
    const current = this.entries.get(itemId)!;
    const code = problem.code ?? "";
    if (code === "ANSWER_REVISION_STALE" && typeof problem.body?.saved_revision === "number") {
      // The server is ahead of our counter. What is on screen is what the student means: send it above that.
      this.retrying = false;
      return this.set({ ...current, status: "LOCAL_ONLY", revision: Math.max(current.revision, problem.body.saved_revision) + 1 });
    }
    if (HALT.includes(code)) return this.halt(code);
    // A checked question takes no more writes, however often they are sent.
    if (REJECT.includes(problem.status ?? 0) || code === "ATTEMPT_ITEM_LOCKED") {
      // A newer edit than the refused one gets its own try.
      return this.set({ ...current, status: current.revision === sent ? "REJECTED" : "LOCAL_ONLY", errorCode: code });
    }
    this.retrying = true;
    await this.set({ ...current, status: "LOCAL_ONLY" });
    const base = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** this.failures++);
    this.cancelRetry = this.env.later(() => {
      this.cancelRetry = null;
      void this.drain();
    }, base / 2 + (this.env.random() * base) / 2);
  }

  async halt(code: string) {
    this.halted = code;
    this.release();
    this.cancelRetry?.();
    this.cancelRetry = null;
    for (const entry of this.unsynced)
      await this.set({ ...entry, status: code === "ATTEMPT_DEADLINE_PASSED" ? "REJECTED" : "LOCAL_ONLY", errorCode: code });
    this.onChange();
  }

  /**
   * Submits once. The key and the exact body are stored before sending: a retry, even after a reload,
   * repeats the same request, so the server answers it once. Unsent answers travel in final_answers.
   */
  async submit<T>(): Promise<T> {
    this.frozen = true;
    this.release();
    this.cancelRetry?.();
    this.cancelRetry = null;
    // Let the save in flight finish; a failure there leaves the answer for final_answers.
    await this.sending;
    let request = await this.store.getSubmit(this.attemptId).catch(() => undefined);
    request ??= this.pendingSubmit;
    if (!request) {
      request = {
        attemptId: this.attemptId,
        key: this.env.uuid(),
        body: {
          final_answers: [...this.entries.values()]
            .filter((e) => e.status !== "SAVED" && e.status !== "REJECTED")
            .map((e) => ({ attempt_item_id: e.itemId, client_revision: e.revision, answer: e.answer, is_flagged: e.flagged })),
          client_submitted_at: new Date(this.env.now()).toISOString(),
        },
      };
      this.pendingSubmit = request;
      await this.store.putSubmit(request).catch(() => {
        this.storageBroken = true;
      });
    }
    const result = await this.transport.submit<T>(request.key, request.body);
    this.closed = true;
    await this.store.clear(this.attemptId).catch(() => {});
    return result;
  }

  private pendingSubmit: SubmitRequest | undefined;

  /** A submit the student confirmed before a reload and that has no answer yet. */
  async hasPendingSubmit() {
    return !!(await this.store.getSubmit(this.attemptId).catch(() => undefined));
  }

  /** The student goes back to the test after a failed submit: the next one is a new request. */
  async cancelSubmit() {
    this.pendingSubmit = undefined;
    await this.store.dropSubmit(this.attemptId).catch(() => {});
    this.frozen = false;
    void this.drain();
  }

  close() {
    // Leaving the screen must not leave the last answer on this device only: send what waits, then stop.
    void this.flush().finally(() => {
      this.closed = true;
      this.release();
      this.cancelRetry?.();
    });
  }
}

export type SaveNotice = { tone: "success" | "warning" | "danger" | "neutral"; text: string };

/** The save line of the test screen. It says "Đã lưu" only when the server has every answer. */
export function saveNotice(queue: AttemptQueue, online: boolean, time: (at: number) => string): SaveNotice {
  const rejected = [...queue.entries.values()].filter((e) => e.status === "REJECTED").length;
  const unsynced = queue.unsynced.length - rejected;
  const kept = queue.storageBroken ? "chỉ còn trên trang này, đừng đóng tab" : "đã lưu trên máy này";
  if (queue.halted) return { tone: "danger", text: queue.unsynced.length ? `Đã dừng lưu, ${queue.unsynced.length} câu chưa lên máy chủ` : "Đã dừng lưu" };
  if (rejected) return { tone: "danger", text: `Máy chủ không nhận ${rejected} câu${unsynced ? `, ${unsynced} câu chưa gửi` : ""}` };
  if (unsynced) {
    if (!online) return { tone: "warning", text: `Ngoại tuyến: ${unsynced} câu chưa đồng bộ, ${kept}` };
    if (queue.retrying) return { tone: "warning", text: `Chưa lưu được ${unsynced} câu lên máy chủ, đang thử lại` };
    if ([...queue.entries.values()].some((e) => e.status === "SYNCING")) return { tone: "neutral", text: "Đang lưu…" };
    return { tone: "neutral", text: `Chưa lưu ${unsynced} câu lên máy chủ` };
  }
  if (queue.lastSavedAt !== null) return { tone: "success", text: `Đã lưu ${time(queue.lastSavedAt)}` };
  return queue.entries.size ? { tone: "success", text: "Đã lưu" } : { tone: "neutral", text: "Chưa có câu trả lời" };
}

export function isAnswered(answer: Answer) {
  if (!answer) return false;
  const a = answer as { selected_option_ids?: unknown[]; statements?: { value: boolean | null }[]; latex?: string; text?: string; attachment_file_ids?: unknown[] };
  return !!(a.selected_option_ids?.length || a.statements?.some((s) => s.value !== null) || a.latex?.trim() || a.text?.trim() || a.attachment_file_ids?.length);
}
