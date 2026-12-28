import assert from "node:assert/strict";
import test from "node:test";
import { APP_FORMULAS, findFormulas, LEVELS } from "./formula-library.ts";
import { checkLatex } from "./latex-check.ts";
import { STRUCTURE_KEYS, suggest, SUGGESTIONS } from "./latex-suggest.ts";

test("every formula of the app can be saved, and every key is its own", () => {
  assert.equal(new Set(APP_FORMULAS.map((f) => f.key)).size, APP_FORMULAS.length);
  // The API stores favourites in 60 characters.
  for (const f of APP_FORMULAS) {
    assert.match(f.key, /^app:[a-z0-9-]{1,50}$/);
    for (const display of [false, true]) assert.equal(checkLatex(f.latex, display), null, f.name);
  }
  for (const level of Object.keys(LEVELS)) assert.ok(APP_FORMULAS.some((f) => f.level === level), level);
});

test("search ignores accents and case, and all words count", () => {
  const names = (text: string, more = {}) => findFormulas(APP_FORMULAS, { text, ...more }).map((f) => f.name);
  assert.deepEqual(names("dinh ly cosin"), ["Định lí côsin"]);
  assert.deepEqual(names("ĐỊNH LÍ CÔSIN"), ["Định lí côsin"]);
  assert.ok(names("tich phan").length > 1);
  assert.deepEqual(names("không có gì như thế"), []);
  assert.ok(findFormulas(APP_FORMULAS, { level: "PRIMARY" }).every((f) => f.level === "PRIMARY"));
  assert.ok(findFormulas(APP_FORMULAS, { topic: "Tối ưu hóa" }).length > 0);
});

test("every suggestion is accepted once its boxes are filled", () => {
  assert.equal(new Set(SUGGESTIONS.map((s) => s.command)).size, SUGGESTIONS.length);
  for (const { command, latex } of [...SUGGESTIONS, ...Object.entries(STRUCTURE_KEYS).map(([command, [latex]]) => ({ command, latex }))])
    assert.equal(checkLatex(`x ${latex.replace(/#[@?]/g, "y")}`), null, command);
});

test("suggestions follow the command left of the caret", () => {
  const commands = (text: string, caret = text.length) => suggest(text, caret)?.items.map((s) => s.command) ?? [];
  assert.equal(commands("x+\\fra")[0], "\\frac");
  assert.equal(suggest("x+\\fra", 6)!.from, 2);
  assert.equal(commands("\\fra+1", 4)[0], "\\frac");
  assert.ok(commands("\\begin{ca").includes("\\begin{cases}"));
  assert.ok(commands("\\om").includes("\\omega"));
  // Nothing after a line break, a finished argument or plain letters.
  for (const text of ["a\\\\fr", "frac", "\\", "\\frac{a", "\\zzz"]) assert.deepEqual(commands(text), [], text);
});
