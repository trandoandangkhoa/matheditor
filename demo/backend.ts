// The part of the API the maths tools use, played by the browser itself: the trial site has no server. The tools call
// /api/... as always; those calls are caught here and kept in IndexedDB. Nothing leaves this computer.
import type { AnswerKey, Question, QuestionContent } from "@/lib/types";

type Stored = Omit<Question, "version"> & { at: number; created: number; versions: { content: QuestionContent; answer_key: AnswerKey; change_note: string | null; at: string }[] };
type Formula = { id: string; name: string; latex: string; row_version: number; updated_at: string; versions: { version_no: number; name: string; latex: string; created_at: string }[] };
type Store = "questions" | "files" | "formulas" | "favorites";

const ORG = "demo-school", ME = "demo-teacher";
const SUBJECTS = [{ id: "math", code: "MATH", name: "Toán" }];
const GRADES = Array.from({ length: 12 }, (_, i) => ({ id: `grade-${i + 1}`, code: String(i + 1), name: `Khối ${i + 1}` }));
const LEVELS = [["NB", "Nhận biết"], ["TH", "Thông hiểu"], ["VD", "Vận dụng"], ["VDC", "Vận dụng cao"]].map(([code, name]) => ({ id: code, code, name }));

let opened: Promise<IDBDatabase> | null = null;
const database = () => (opened ??= new Promise((resolve, reject) => {
  const request = indexedDB.open("mathplatform-demo", 1);
  request.onupgradeneeded = () => ["questions", "files", "formulas", "favorites"].forEach((name) => request.result.createObjectStore(name));
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
}));

/** One step on one store, done when it is safely written. */
async function step<T>(store: Store, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = work(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}
const get = <T,>(store: Store, id: string) => step<T | undefined>(store, "readonly", (s) => s.get(id));
const all = <T,>(store: Store) => step<T[]>(store, "readonly", (s) => s.getAll());
const put = (store: Store, id: string, value: unknown) => step(store, "readwrite", (s) => s.put(value, id));
const remove = (store: Store, id: string) => step(store, "readwrite", (s) => s.delete(id));

export async function clearAll() {
  for (const store of ["questions", "files", "formulas", "favorites"] as const) await step(store, "readwrite", (s) => s.clear());
  for (const key of Object.keys(localStorage)) if (key.startsWith("mp.")) localStorage.removeItem(key);
}

const shown = new Map<string, string>();
async function urlOf(id: string) {
  if (!shown.has(id)) {
    const file = await get<Blob>("files", id);
    if (!file) return undefined;
    shown.set(id, URL.createObjectURL(file));
  }
  return shown.get(id);
}
/** Pictures get an address to be read at, as the real API gives them. */
async function withPictures<T>(value: T): Promise<T> {
  if (Array.isArray(value)) return Promise.all(value.map(withPictures)) as Promise<T>;
  if (!value || typeof value !== "object") return value;
  const copy = Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await withPictures(v)])));
  if (copy.type === "image" && typeof copy.file_id === "string") copy.url = await urlOf(copy.file_id);
  return copy as T;
}

class Refusal extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}
const must = <T,>(value: T | undefined): T => {
  if (value === undefined) throw new Refusal(404, "NOT_FOUND");
  return value;
};

async function answer(path: string, method: string, body: Record<string, unknown> | undefined, version: string | null): Promise<unknown> {
  const now = new Date().toISOString();
  const current = (row: { row_version: number }) => {
    if (version !== null && version !== `"${row.row_version}"`) throw new Refusal(412, "CONCURRENCY_CONFLICT");
  };
  const parts = path.split("/");
  const [kind, id, part, number, last] = parts;

  if (path === "auth/refresh") return { access_token: "demo" };
  if (path === "me") return { id: ME, full_name: "Người dùng thử", email: null, phone: null, date_of_birth: null, row_version: 1 };
  if (path === "organizations") return page([{ id: ORG, name: "Bản dùng thử", code: "demo", org_type: "SCHOOL", status: "ACTIVE", member_status: "ACTIVE", roles: ["TEACHER"] }]);
  if (path === "subjects") return SUBJECTS;
  if (path === "subjects/grade-levels") return GRADES;
  if (path === "subjects/cognitive-levels") return LEVELS;
  if (kind === "subjects" && part === "curricula") return page([]);

  if (kind === "files") {
    if (method === "POST" && !id) {
      const made = crypto.randomUUID();
      return { id: made, upload: { url: UPLOAD + made, headers: { "content-type": String(body!.content_type) } } };
    }
    if (part === "finalize") return {};
    if (part === "download-url") return { url: must(await urlOf(id)) };
  }

  if (kind === "questions") {
    const meta = () => ({
      grade_level: GRADES.find((g) => g.id === body!.grade_level_id) ?? null, cognitive_level: LEVELS.find((l) => l.code === body!.cognitive_level_code) ?? null,
      difficulty: (body!.difficulty as number) ?? null, default_score: body!.default_score as number, tags: (body!.tags as string[]) ?? [],
    });
    const view = async ({ versions, ...q }: Stored, no = versions.length) => ({ ...q, latest_version_no: versions.length, version: { version_no: no, content: await withPictures(versions[no - 1].content) } });
    if (!id) {
      if (method === "GET") return page(await Promise.all((await all<Stored>("questions")).sort((a, b) => a.created - b.created).map((q) => view(q))));
      const made: Stored = {
        id: crypto.randomUUID(), code: null, question_type: String(body!.question_type), status: "DRAFT", visibility: "PRIVATE", subject_id: String(body!.subject_id), ...meta(), nodes: [], can_edit: true,
        current_version_no: 0, latest_version_no: 1, row_version: 1, at: Date.now(), created: performance.timeOrigin + performance.now(),
        versions: [{ content: body!.content as QuestionContent, answer_key: body!.answer_key as AnswerKey, change_note: null, at: now }],
      };
      await put("questions", made.id, made);
      return { id: made.id, row_version: 1 };
    }
    const question = must(await get<Stored>("questions", id));
    if (method === "DELETE") return void (await remove("questions", id));
    if (method !== "GET") current(question);
    const save = async (next: Partial<Stored>) => {
      const saved = { ...question, ...next, at: Date.now(), row_version: question.row_version + 1 };
      await put("questions", id, saved);
      return saved;
    };
    if (!part) return method === "PATCH" ? view(await save(meta())) : view(question);
    if (part === "versions" && !number) {
      if (method === "GET") return question.versions.map((v, i) => ({ version_no: i + 1, created_at: v.at, created_by: ME, change_note: v.change_note, published_at: null, used_in_assessments: 0 })).reverse();
      const saved = await save({ versions: [...question.versions, { content: body!.content as QuestionContent, answer_key: body!.answer_key as AnswerKey, change_note: (body!.change_note as string) ?? null, at: now }] });
      return { version_no: saved.versions.length, version_id: `${id}-${saved.versions.length}`, row_version: saved.row_version };
    }
    if (part === "versions") {
      const found = must(question.versions[Number(number) - 1]);
      return last === "answer-key" ? { version_no: Number(number), answer_key: await withPictures(found.answer_key), revision_no: 1 } : { version_no: Number(number), content: await withPictures(found.content) };
    }
  }

  if (kind === "formulas") {
    const view = ({ versions, ...f }: Formula) => ({ ...f, is_mine: true, version_no: versions.length });
    if (id === "favorites") {
      const key = decodeURIComponent(parts.slice(2).join("/"));
      return void (await (method === "PUT" ? put("favorites", key, key) : remove("favorites", key)));
    }
    if (!id) {
      if (method === "GET") return { items: (await all<Formula>("formulas")).map(view), favorites: await all<string>("favorites") };
      const made = { ...body, id: crypto.randomUUID(), row_version: 1, updated_at: now, versions: [{ version_no: 1, name: body!.name, latex: body!.latex, created_at: now }] } as Formula;
      await put("formulas", made.id, made);
      return view(made);
    }
    const formula = must(await get<Formula>("formulas", id));
    if (part === "versions") return [...formula.versions].reverse();
    current(formula);
    if (method === "DELETE") return void (await remove("formulas", id));
    const changed = formula.latex !== body!.latex;
    const next = { ...formula, ...body, row_version: formula.row_version + 1, updated_at: now, versions: changed ? [...formula.versions, { version_no: formula.versions.length + 1, name: body!.name, latex: body!.latex, created_at: now }] : formula.versions } as Formula;
    await put("formulas", id, next);
    return view(next);
  }
  throw new Refusal(404, "NOT_FOUND");
}
const page = <T,>(items: T[]) => ({ items, page: 1, pageSize: items.length, totalCount: items.length });

const UPLOAD = "/api/demo-upload/";

/** Catches the calls to the API. Called once, before anything is shown. */
export function install() {
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = /^\/api\/(?:v1\/)?([^?]*)/.exec(url)?.[1];
    if (path === undefined) return real(input, init);
    const reply = (status: number, value?: unknown) => new Response(value === undefined ? null : JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
    try {
      const value = await answer(path, init?.method ?? "GET", init?.body ? JSON.parse(String(init.body)) : undefined, new Headers(init?.headers).get("if-match"));
      return value === undefined ? reply(204) : reply(200, value);
    } catch (error) {
      if (error instanceof Refusal) return reply(error.status, { status: error.status, code: error.code });
      console.error(error);
      // The browser refuses storage (a private window) or has no room left.
      return reply(500, { status: 500, code: "INTERNAL_ERROR" });
    }
  };

  // Uploads go through XMLHttpRequest (lib/put-file.ts): the picture goes into the same store.
  const { open, send } = XMLHttpRequest.prototype;
  const uploads = new WeakMap<XMLHttpRequest, string>();
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    if (String(url).startsWith(UPLOAD)) uploads.set(this, String(url).slice(UPLOAD.length));
    return (open as (...all: unknown[]) => void).call(this, method, url, ...(rest.length ? rest : [true]));
  } as typeof open;
  XMLHttpRequest.prototype.send = function (body) {
    const id = uploads.get(this);
    if (!id) return send.call(this, body);
    put("files", id, body).then(() => {
      Object.defineProperty(this, "status", { value: 200 });
      this.dispatchEvent(new ProgressEvent("load"));
    }, () => this.dispatchEvent(new ProgressEvent("error")));
  };
}
