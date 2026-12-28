// Copies of unsaved work, kept in this browser. Plain functions over a Storage: node:test loads them.

/** `rowVersion` is the version the work started from: saving it later must still notice a newer one. */
export type Saved<T> = { at: number; rowVersion?: number; value: T };

const PREFIX = "mp.draft:";
const KEEP = 7 * 24 * 60 * 60_000;

/** All copies of one thing (`target`: a question's id, or "new") by one user in one organization start with this. */
export const draftPrefix = (userId: string, organizationId: string, target: string) => `${PREFIX}${userId}:${organizationId}:${target}:`;

const keys = (storage: Storage, prefix = PREFIX) =>
  Array.from({ length: storage.length }, (_, i) => storage.key(i)!).filter((key) => key.startsWith(prefix));

/** False when the browser has no room left or refuses storage. */
export function putDraft<T>(storage: Storage, key: string, saved: Saved<T>) {
  try {
    storage.setItem(key, JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}

/** The copies under a prefix, newest first. Old and unreadable ones, whosever they are, are thrown away on the way. */
export function draftsOf<T>(storage: Storage, prefix: string, now = Date.now()): { key: string; saved: Saved<T> }[] {
  const found: { key: string; saved: Saved<T> }[] = [];
  for (const key of keys(storage)) {
    let saved: Saved<T> | null = null;
    try {
      saved = JSON.parse(storage.getItem(key)!);
    } catch {
      // Cut short or not ours: removed below.
    }
    if (typeof saved?.at !== "number" || !saved.value || now - saved.at > KEEP) storage.removeItem(key);
    else if (key.startsWith(prefix)) found.push({ key, saved });
  }
  return found.sort((a, b) => b.saved.at - a.saved.at);
}

export const countDrafts = (storage: Storage) => keys(storage).length;
export const clearDrafts = (storage: Storage) => keys(storage).forEach((key) => storage.removeItem(key));
