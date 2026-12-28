import assert from "node:assert/strict";
import test from "node:test";
import { mathPieces, textToDoc } from "./paste-math.ts";

test("LaTeX between dollar signs becomes formulas, the words stay", () => {
  assert.deepEqual(textToDoc("Cho $x^2$ và\r\n$$\\frac{1}{2}$$\r\nhết", false), [
    { type: "paragraph", content: [{ type: "text", text: "Cho " }, { type: "mathInline", attrs: { latex: "x^2" } }, { type: "text", text: " và" }] },
    { type: "mathBlock", attrs: { latex: "\\frac{1}{2}" } },
    { type: "paragraph", content: [{ type: "text", text: "hết" }] },
  ]);
  // A list item or cell holds only running text.
  assert.deepEqual(textToDoc("$$x$$", true), [{ type: "paragraph", content: [{ type: "mathInline", attrs: { latex: "x" } }] }]);
});

test("money, broken and refused LaTeX stay text, word for word", () => {
  for (const text of ["Giá $5 và $10", "không có gì", "$\\href{http://x}{y}$", "$\\frac{1}$", "$ x $"]) assert.equal(mathPieces(text), null, text);
  const mixed = mathPieces("$x$ và $\\foo$")!;
  assert.deepEqual(mixed.map((s) => [s.math, s.value]), [[true, "x"], [false, " và "], [false, "$\\foo$"]]);
});
