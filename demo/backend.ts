// The part of the API the maths tools use, played by the browser itself: the trial site has no server. The tools call
// /api/... as always; those calls are caught here and kept in IndexedDB. Nothing leaves this computer.
import type { DocNode, Paper } from "@/lib/doc-nodes";

type Stored = { id: string; title: string; content: DocNode; paper: Paper; updated_at: string; row_version: number };
type Formula = { id: string; name: string; latex: string; row_version: number; updated_at: string; versions: { version_no: number; name: string; latex: string; created_at: string }[] };
type Store = "documents" | "files" | "formulas" | "favorites";
/** "questions" is what an earlier version of this site kept; it is left alone. */
const STORES = ["questions", "files", "formulas", "favorites", "documents"];

const ORG = "demo-school", ME = "demo-teacher";

let opened: Promise<IDBDatabase> | null = null;
const database = () => (opened ??= new Promise((resolve, reject) => {
  const request = indexedDB.open("mathplatform-demo", 2);
  request.onupgradeneeded = () => STORES.filter((name) => !request.result.objectStoreNames.contains(name)).forEach((name) => request.result.createObjectStore(name));
  request.onsuccess = () => {
    // A later version of the page in another tab must be able to change the stores.
    request.result.onversionchange = () => {
      request.result.close();
      opened = null;
    };
    resolve(request.result);
  };
  const fail = () => {
    opened = null;
    reject(request.error ?? new Refusal(503, "SERVICE_UNAVAILABLE"));
  };
  request.onerror = fail;
  // Another tab still runs the earlier version of this page.
  request.onblocked = fail;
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
  if (typeof copy.file_id === "string") copy.url = await urlOf(copy.file_id);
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
  const [kind, id, part] = parts;

  if (path === "auth/refresh") return { access_token: "demo" };
  if (path === "me") return { id: ME, full_name: "Người dùng thử", email: null, phone: null, date_of_birth: null, row_version: 1 };
  if (path === "organizations") return page([{ id: ORG, name: "Bản dùng thử", code: "demo", org_type: "SCHOOL", status: "ACTIVE", member_status: "ACTIVE", roles: ["TEACHER"] }]);

  if (kind === "files") {
    if (method === "POST" && !id) {
      const made = crypto.randomUUID();
      return { id: made, upload: { url: UPLOAD + made, headers: { "content-type": String(body!.content_type) } } };
    }
    if (part === "finalize") return {};
    if (part === "download-url") return { url: must(await urlOf(id)) };
  }

  if (kind === "documents") {
    if (!id) return page((await all<Stored>("documents")).map(({ id, title, updated_at }) => ({ id, title, updated_at })).sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
    const kept = await get<Stored>("documents", id);
    if (method === "GET") return withPictures(must(kept));
    if (method === "DELETE") return void (await remove("documents", id));
    // The page names a new document itself: version 0 is one that is not here yet.
    current({ row_version: kept?.row_version ?? 0 });
    // The addresses of pictures live only as long as the page.
    const content = JSON.parse(JSON.stringify(body!.content), (key, value) => (key === "url" ? undefined : value)) as DocNode;
    const next: Stored = { id, title: String(body!.title), content, paper: body!.paper as Paper, updated_at: now, row_version: (kept?.row_version ?? 0) + 1 };
    await put("documents", id, next);
    return { row_version: next.row_version };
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
