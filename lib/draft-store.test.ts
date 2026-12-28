import assert from "node:assert/strict";
import { test } from "node:test";
import { clearDrafts, countDrafts, draftPrefix, draftsOf, putDraft } from "./draft-store.ts";

function memory(room = Infinity): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { if (v.length > room) throw new Error("QuotaExceededError"); map.set(k, v); },
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
  };
}

test("copies come back newest first, only those of the same user, organization and question", () => {
  const storage = memory();
  const mine = draftPrefix("u1", "o1", "new");
  putDraft(storage, mine + "a", { at: 1000, value: { stem: "cũ" } });
  putDraft(storage, mine + "b", { at: 2000, rowVersion: 7, value: { stem: "\\frac{1}{2}" } });
  putDraft(storage, draftPrefix("u2", "o1", "new") + "c", { at: 3000, value: {} });
  putDraft(storage, draftPrefix("u1", "o2", "new") + "d", { at: 3000, value: {} });
  putDraft(storage, draftPrefix("u1", "o1", "q1") + "e", { at: 3000, value: {} });
  const found = draftsOf<{ stem: string }>(storage, mine, 4000);
  assert.deepEqual(found.map((f) => f.saved.value.stem), ["\\frac{1}{2}", "cũ"]);
  assert.equal(found[0].saved.rowVersion, 7);
});

test("copies older than a week and broken ones are removed; other keys stay", () => {
  const storage = memory();
  const mine = draftPrefix("u", "o", "new");
  putDraft(storage, mine + "old", { at: 0, value: {} });
  storage.setItem(mine + "broken", "{");
  storage.setItem(mine + "null", "null");
  storage.setItem("mp.organization", "o");
  assert.deepEqual(draftsOf(storage, mine, 8 * 864e5), []);
  assert.equal(storage.length, 1);
});

test("a full browser is reported, and signing out leaves nothing", () => {
  assert.equal(putDraft(memory(10), "mp.draft:x", { at: 1, value: "x".repeat(50) }), false);
  const storage = memory();
  putDraft(storage, "mp.draft:x", { at: 1, value: 1 });
  storage.setItem("mp.formula-board", "none");
  assert.equal(countDrafts(storage), 1);
  clearDrafts(storage);
  assert.equal(countDrafts(storage), 0);
  assert.equal(storage.getItem("mp.formula-board"), "none");
});
