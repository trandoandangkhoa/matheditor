import assert from "node:assert/strict";
import test from "node:test";
import { fitTemplate, FORMULA_GROUPS, MATRIX_KINDS, matrixTemplate } from "./formula-templates.ts";
import { checkLatex, sameDrawing, tidyLatex } from "./latex-check.ts";
import { fromDoc, toDoc } from "./question-doc.ts";
import type { Block } from "./blocks.ts";

const fill = (latex: string) => latex.replace(/#[@?]/g, "x");

test("19 groups, no name twice, and every template and button drawing is accepted", () => {
  assert.equal(FORMULA_GROUPS.length, 19);
  const items = FORMULA_GROUPS.flatMap((g) => g.items);
  assert.equal(new Set(items.map(([name]) => name)).size, items.length);
  assert.equal(new Set(FORMULA_GROUPS.map((g) => g.name)).size, 19);
  for (const [name, shown, latex] of items)
    for (const display of [false, true]) {
      // A bare "^{…}" needs something to sit on, as fitTemplate gives it.
      assert.equal(checkLatex(`x ${fill(latex)}`, display), null, name);
      assert.equal(checkLatex(shown, display), null, name);
    }
});

test("every matrix size of every kind is accepted", () => {
  for (const [env] of MATRIX_KINDS)
    for (let rows = 1; rows <= 6; rows++)
      for (let columns = 1; columns <= 6; columns++) assert.equal(checkLatex(fill(matrixTemplate(env, rows, columns))), null);
});

test("what the server refuses is refused here", () => {
  const refused = [
    "", "   ", "a".repeat(2001), "\\href{u}{x}", "\\def\\a{1}", "\\htmlClass{a}{b}", "\\includegraphics{a}", "x\\", "{x", "x}", "$x$",
    "{".repeat(41) + "x" + "}".repeat(41), "\\begin{cases}a", "\\begin{cases}a\\end{matrix}", "\\left(x", "x\\right)",
  ];
  for (const latex of refused) assert.notEqual(checkLatex(latex), null, latex);
  for (const latex of ["a".repeat(2000), "5\\$", "\\{x\\}", "\\leftarrow x\\rightarrow", "\\text{hoặc}"]) assert.equal(checkLatex(latex), null, latex);
});

test("empty boxes and what KaTeX cannot draw are refused", () => {
  const empty = [
    "\\frac{\\placeholder{}}{2}", "\\frac{}{2}", "\\frac{1}{}", "x^{}", "x_{}", "\\sqrt{}", "\\sqrt[3]{}",
    "\\begin{pmatrix}a & \\\\ c & d\\end{pmatrix}", "\\begin{pmatrix}a &  & b\\end{pmatrix}", "\\begin{cases}\\\\ x\\end{cases}", "\\begin{cases}a &  & b\\end{cases}",
  ];
  for (const latex of empty) assert.match(checkLatex(latex) ?? "", /ô trống/, latex);
  for (const latex of ["{}_{a}^{b}C", "\\frac{1}{2}{}_{a}^{b}C", "\\begin{aligned}a&=b\\\\&=c\\end{aligned}", "\\begin{pmatrix}a&b\\\\c&d\\\\\\end{pmatrix}", "\\left\\{x\\right\\}"])
    assert.equal(checkLatex(latex), null, latex);
  assert.match(checkLatex("\\foo{x}")!, /\\foo/);
  for (const latex of ["\\differentialD x", "\\exponentialE", "\\imaginaryI", "\\mleft(x\\mright)", "x^1^2", "\\frac{1}"]) assert.notEqual(checkLatex(latex), null, latex);
});

test("MathLive's spelling of lim sup is read back, and a dropped part is noticed", () => {
  assert.equal(tidyLatex("\\operatorname*{\\mathrm{lim\\,sup}}_{n}a"), "\\limsup_{n}a");
  assert.equal(tidyLatex("\\operatorname*{\\mathrm{argmin}}_{x}\\operatorname{\\mathrm{rank}}A"), "\\operatorname*{argmin}_{x}\\operatorname{rank}A");
  assert.equal(tidyLatex("f^{\\doubleprime}(x)"), "f^{\\prime\\prime}(x)");
  assert.equal(sameDrawing("x^{2}+\\frac{1}{2}", "x^2+\\frac12"), true);
  assert.equal(sameDrawing("\\color{red}{x}+y", "x+y"), false);
});

test("a second script of the same kind goes round the first", () => {
  assert.equal(fitTemplate("#@^{#?}", false, "_1^{2}").wrap, true);
  assert.equal(fitTemplate("#@_{#?}^{#?}", false, "^2").wrap, true);
  assert.equal(fitTemplate("#@_{#?}", false, "^2").wrap, undefined);
});

// The ten cases of the request, as the browser run obtained them.
const CASES: string[] = [
  "\\dfrac{1}{2+\\dfrac34}",
  "\\sqrt{2+\\sqrt[3]{3+\\sqrt[4]{x}}}",
  "\\int_0^1x^2\\,\\mathrm{d}x",
  "\\sum_{k=1}^{n}k^2",
  "\\begin{pmatrix}1 & 2\\\\ 4 & 5\\\\ 7 & 8\\\\ a & b\\end{pmatrix}",
  "\\begin{cases}x+y=5\\\\ x-y=1\\\\ 2x=6\\end{cases}",
  "\\frac{\\partial u}{\\partial x}=\\iint_{D}f\\,\\mathrm{d}x\\,\\mathrm{d}y",
  "\\alpha\\beta\\varphi\\Omega\\Delta\\mathrm{A}\\pi",
  "\\lim_{x\\to+\\infty}\\dfrac{\\sum_{i=1}^{n}\\sqrt{\\left|x_{i}+\\frac{1}{i}\\right|}}{\\prod_{j=1}^{m}\\log_2j}",
  "\\frac{1}{x}+2-y",
];

test("the ten cases are accepted and survive the editor's document unchanged", () => {
  for (const latex of CASES) {
    assert.equal(checkLatex(latex, true), null, latex);
    const blocks: Block[] = [{ type: "text", segments: [{ t: "text", v: "Cho " }, { t: "math", latex }] }, { type: "math_block", latex }];
    assert.deepEqual(fromDoc(toDoc(blocks)), blocks, latex);
  }
});
