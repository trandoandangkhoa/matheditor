import assert from "node:assert/strict";
import { test } from "node:test";
import { APP_FORMULAS } from "./formula-library.ts";
import { checkLatex } from "./latex-check.ts";
import { emptyReport, mathmlToLatex, officeHtml, ommlToLatex, pasteNotice, readFormula } from "./office-math.ts";
import { toOmml } from "./omml.ts";
import { textToDoc } from "./paste-math.ts";

/** A run the way Word writes it on the clipboard. */
const r = (text: string, upright = false) => (upright ? `<span style='font-family:"Cambria Math",serif'><m:r><m:rPr><m:scr m:val="roman"/><m:sty m:val="p"/></m:rPr>${text}</m:r></span>` : `<i><span lang=VI><m:r>${text}</m:r></span></i>`);

test("Word's structures become LaTeX", () => {
  const cases: [string, string][] = [
    [`<m:f><m:num>${r("x")}</m:num><m:den>${r("2", true)}</m:den></m:f>`, "\\frac{x}{2}"],
    [`<m:rad><m:radPr><m:degHide m:val="on"/></m:radPr><m:deg></m:deg><m:e>${r("x")}</m:e></m:rad>`, "\\sqrt{x}"],
    [`<m:rad><m:deg>${r("3", true)}</m:deg><m:e>${r("x")}</m:e></m:rad>`, "\\sqrt[3]{x}"],
    [`<m:sSubSup><m:e>${r("x")}</m:e><m:sub>${r("1", true)}</m:sub><m:sup>${r("2", true)}</m:sup></m:sSubSup>`, "x_{1}^{2}"],
    [`<m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub>${r("i")}${r("=1", true)}</m:sub><m:sup>${r("n")}</m:sup><m:e>${r("i")}</m:e></m:nary>`, "\\sum_{i=1}^{n}i"],
    // Without a sign of its own Word means an integral.
    [`<m:nary><m:sub>${r("0", true)}</m:sub><m:sup>${r("1", true)}</m:sup><m:e>${r("x")}</m:e></m:nary>`, "\\int_{0}^{1}x"],
    [`<m:func><m:fName>${r("sin", true)}</m:fName><m:e>${r("x")}</m:e></m:func>`, "\\sin x"],
    [`<m:func><m:fName><m:limLow><m:e>${r("lim", true)}</m:e><m:lim>${r("x→0")}</m:lim></m:limLow></m:fName><m:e>${r("x")}</m:e></m:func>`, "\\lim_{x\\to 0}x"],
    [`<m:d><m:dPr><m:begChr m:val="{"/><m:endChr m:val=""/></m:dPr><m:e><m:eqArr><m:e>${r("x")}${r("=1", true)}</m:e><m:e>${r("y")}${r("=2", true)}</m:e></m:eqArr></m:e></m:d>`, "\\begin{cases}x=1\\\\y=2\\end{cases}"],
    [`<m:d><m:e><m:m><m:mr><m:e>${r("a")}</m:e><m:e>${r("b")}</m:e></m:mr><m:mr><m:e>${r("c")}</m:e><m:e>${r("d")}</m:e></m:mr></m:m></m:e></m:d>`, "\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}"],
    [`<m:d><m:e><m:f><m:fPr><m:type m:val="noBar"/></m:fPr><m:num>${r("n")}</m:num><m:den>${r("k")}</m:den></m:f></m:e></m:d>`, "\\binom{n}{k}"],
    [`<m:acc><m:accPr><m:chr m:val="⃗"/></m:accPr><m:e>${r("AB")}</m:e></m:acc>`, "\\overrightarrow{AB}"],
    [`<m:acc><m:e>${r("ABC")}</m:e></m:acc>`, "\\widehat{ABC}"],
    [r("x∈ℝ, a≤b"), "x\\in \\mathbb{R}, a\\le b"],
    [r("𝑥+𝛼"), "x+\\alpha"],
    [`<m:r><m:rPr><m:nor/></m:rPr>nếu x &gt; 0</m:r>`, "\\text{nếu x > 0}"],
  ];
  for (const [omml, latex] of cases) assert.equal(ommlToLatex(`<m:oMath>${omml}</m:oMath>`), latex);
});

test("MathML, with a namespace or without, becomes LaTeX; LaTeX kept beside it comes first", () => {
  assert.equal(mathmlToLatex("<math><mfrac><mn>1</mn><mi>x</mi></mfrac><mo>&#x2264;</mo><msqrt><mi>y</mi></msqrt></math>"), "\\frac{1}{x}\\le \\sqrt{y}");
  assert.equal(mathmlToLatex("<mml:math><mml:msup><mml:mi>x</mml:mi><mml:mn>2</mml:mn></mml:msup></mml:math>"), "x^{2}");
  assert.equal(mathmlToLatex("<math><mfenced open='{' close=''><mtable><mtr><mtd><mi>x</mi></mtd></mtr><mtr><mtd><mi>y</mi></mtd></mtr></mtable></mfenced></math>"), "\\begin{cases}x\\\\y\\end{cases}");
  assert.equal(mathmlToLatex("<math><semantics><mi>x</mi><annotation encoding=\"application/x-tex\">{\\displaystyle x&lt;1}</annotation></semantics></math>"), "x<1");
});

test("every formula of the library survives the way to Word and back", () => {
  for (const { latex } of APP_FORMULAS) {
    const report = emptyReport();
    // Word writes its letters straight into the run.
    const omml = toOmml(latex, true)!.omml.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/g, "").replace(/<\/?m:t[^>]*>/g, "");
    const back = readFormula(`<m:oMath>${omml}</m:oMath>`, true, report);
    assert.ok("latex" in back && checkLatex(back.latex, true) === null, latex);
    assert.deepEqual([report.failed, report.changed], [0, 0], latex);
  }
});

const equation = (inner: string) => `<!--[if gte msEquation 12]>${inner}<![endif]--><![if !msEquation]><span><!--[if gte vml 1]><v:shape/><![endif]--><![if !vml]><img src="file:///C:/x.png"><![endif]></span><![endif]>`;

test("a page of Word: formulas in place, their pictures gone, MathType marked and reported", () => {
  const report = emptyReport();
  const html = officeHtml(`<p>Cho ${equation(`<m:oMath>${r("x")}</m:oMath>`)} và</p>${equation(`<m:oMathPara><m:oMath>${r("y&lt;1")}</m:oMath></m:oMathPara>`)}<p>hết <!--[if gte mso 9]><xml><o:OLEObject Type="Embed" ProgID="Equation.DSMT4" ShapeID="a"></o:OLEObject></xml><![endif]--></p>`, report);
  assert.equal(html, '<p>Cho <span data-math-inline="" data-latex="x"></span> và</p><div data-math-block="" data-latex="y&lt;1"></div><p>hết [công thức MathType]</p>');
  assert.deepEqual(report, { formulas: ["x", "y<1"], failed: 0, changed: 0, mathtype: 1 });
  assert.match(pasteNotice(report)!, /^1 công thức MathType chưa dán được/);
  assert.equal(pasteNotice(emptyReport()), null);
});

test("markup and commands hidden in a formula stay harmless, and broken markup does not hang", () => {
  const report = emptyReport();
  const html = officeHtml(equation(`<m:oMath><m:r>"&gt;&lt;img onerror=alert(1)&gt;\\href{javascript:x}{y}</m:r></m:oMath>`), report);
  assert.doesNotMatch(html, /<img|\\href/);
  const tex = readFormula('<math><annotation encoding="application/x-tex">\\href{javascript:alert(1)}{x}</annotation><mi>x</mi></math>', false, emptyReport());
  assert.deepEqual(tex, { text: "x" });
  const start = Date.now();
  for (const bad of ["<m:oMath>".repeat(20000), "<math " + "a='".repeat(20000), "<m:f>".repeat(5000) + "x", '<!--[if gte mso 9]>'.repeat(3000)]) officeHtml(equation(bad) + bad, emptyReport());
  assert.ok(Date.now() - start < 3000, `${Date.now() - start} ms`);
});

test("MathML copied as plain text, as MathType can, becomes a formula", () => {
  const markup = "<!-- MathType@Translator@5@5@MathML2 (no namespace).tdl@ -->\n<math display='block'><msup><mi>x</mi><mn>2</mn></msup></math>";
  assert.deepEqual(textToDoc(markup, false), [{ type: "mathBlock", attrs: { latex: "x^{2}" } }]);
  assert.equal(textToDoc("a < math > b", false), null);
});
