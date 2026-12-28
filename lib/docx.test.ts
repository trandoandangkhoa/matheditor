import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";
import type { Block } from "./blocks.ts";
import { toDocx } from "./docx.ts";
import { answerText, columnsFor, fileName, type Exam, type ExamItem } from "./exam.ts";
import { APP_FORMULAS } from "./formula-library.ts";
import { FORMULA_GROUPS } from "./formula-templates.ts";
import { toOmml } from "./omml.ts";

const words = (omml: string) => [...omml.matchAll(/<m:t[^>]*>([^<]*)<\/m:t>/g)].map((m) => m[1]).join("");
/** Every opened element is closed in order. */
function wellFormed(xml: string) {
  const open: string[] = [];
  for (const [, close, tag, self] of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>/g)) {
    if (close) assert.equal(open.pop(), tag);
    else if (!self) open.push(tag);
  }
  assert.deepEqual(open, []);
}

test("each kind of formula becomes Word's own structure", () => {
  const cases: [string, RegExp][] = [
    ["\\frac{1}{2+\\frac{3}{4}}", /<m:den>.*<m:f>.*<\/m:f><\/m:den>/],
    ["\\sqrt[3]{1+\\sqrt{x}}", /<m:deg>.*<m:e>.*<m:rad>/],
    ["x_{1}^{2}", /<m:sSubSup>/],
    ["\\begin{cases}x+y=1\\\\x-y=0\\end{cases}", /<m:begChr m:val="\{"\/><m:endChr m:val=""\/>.*<m:mr>.*<m:mr>/],
    ["\\begin{pmatrix}1&2&3\\\\4&5&6\\\\7&8&9\\end{pmatrix}", /<m:d>.*(<m:mr>(<m:e>.*?<\/m:e>){3}<\/m:mr>){3}/],
    ["\\int_{0}^{1}x\\,\\mathrm{d}x", /<m:nary>.*m:val="∫".*<m:sub>.*<m:sup>.*<m:e>/],
    ["\\sum_{n=1}^{\\infty}\\frac{1}{n^2}", /m:val="∑".*m:val="(undOvr|subSup)".*<m:e><m:f>/],
    ["\\frac{\\partial^2 u}{\\partial x\\partial y}", /<m:num><m:sSup>/],
    ["\\lim_{x\\to 0}\\frac{\\sin x}{x}", /<m:func><m:fName>.*lim.*<m:e><m:f><m:fPr>.*<m:func>/],
    ["\\vec{a}\\widehat{ABC}\\overline{AB}", /<m:acc>.*<m:acc>.*<m:bar>/],
    ["\\binom{n}{k}", /noBar/],
    ["\\overset{\\frown}{AB}", /<m:groupChr>.*⏜.*>A<.*>B</],
    ["\\iint_{D}f(x,y)\\,dx=1", />,<.*>y<.*<\/m:nary>.*>=</],
    ["\\sin 2a+1", /<m:e>.*>2<.*>a<.*<\/m:func>.*>\+</],
    ["\\cos(a+b)\\sin x", />\)<\/m:t><\/m:r><\/m:e><\/m:func><m:func>/],
    ["A\\not\\subset B", />⊄</],
    ["a\\not\\perp b", /strikeBLTR/],
    ["a\\bmod b", />\u2005<.*>m<.*>o<.*>d<.*>\u2005</],
  ];
  for (const [latex, structure] of cases) {
    const { omml, notes } = toOmml(latex, true)!;
    assert.match(omml, structure, latex);
    assert.deepEqual(notes, [], latex);
    wellFormed(omml);
  }
});

test("no formula of the library or the board is lost, and none leaves an empty box", () => {
  const board = FORMULA_GROUPS.flatMap((g) => g.items.map(([, , latex]) => latex.replace(/#[@?]/g, "x")));
  for (const latex of [...APP_FORMULAS.map((f) => f.latex), ...board]) {
    const found = toOmml(latex, true);
    assert.ok(found, latex);
    wellFormed(found.omml);
    assert.deepEqual(found.notes, [], latex);
    assert.doesNotMatch(found.omml, /<m:(e|num|den|fName|lim)><\/m:\1>/, latex);
  }
});

test("Vietnamese in a formula keeps its accents; markup in it stays text", () => {
  const all = "ăằắẳẵặâầấẩẫậđèẹêềếểễệìịòọôồốổỗộơờớởỡợùụưừứửữựỳỵ";
  for (const letter of all + all.toUpperCase()) assert.equal(words(toOmml(`\\text{${letter}}`)!.omml), letter);
  assert.equal(words(toOmml("a<b\\text{ \\& <w:p>}")!.omml), "a&lt;b\u00a0&amp;\u00a0&lt;w:p&gt;".replaceAll("\u00a0", words(toOmml("\\text{ }")!.omml)));
});

test("what Word cannot show is named, and what cannot be read is refused", () => {
  assert.deepEqual(toOmml("\\begin{array}{cc}a&b\\\\\\hline c&d\\end{array}")!.notes, ["các cột thẳng hàng tuyệt đối ở hai bên đường kẻ ngang"]);
  assert.equal(toOmml("\\foo{x}"), null);
});

test("\\dfrac keeps its size in a line, and a table keeps its horizontal lines", () => {
  const sizes = (latex: string, display = false) => [...toOmml(latex, display)!.omml.matchAll(/<w:sz w:val="(\d+)"/g)].map((m) => m[1]);
  assert.deepEqual(sizes("x+\\dfrac{1}{2}"), ["33", "33"]);
  assert.deepEqual(sizes("\\frac{1}{2}"), []);
  assert.deepEqual(sizes("\\dfrac{1}{2}", true), []);
  assert.deepEqual(sizes("\\dfrac{1}{2+\\dfrac{3}{4}}"), ["33", "33", "33", "40", "40"]);
  assert.deepEqual(sizes("\\dfrac{1}{2+\\dfrac{3}{4}}", true), []);
  assert.deepEqual(sizes("\\begin{cases}x=\\dfrac{1}{2}\\\\y=1\\end{cases}"), ["33", "33"]);
  const { omml, notes } = toOmml("\\begin{array}{r}12\\\\34\\\\\\hline 46\\end{array}", true)!;
  assert.match(omml, /<m:bar><m:barPr><m:pos m:val="bot"\/><\/m:barPr>.*>12<.*>34<.*<\/m:bar>.*>46</);
  assert.deepEqual(notes, []);
  wellFormed(omml);
});

const text = (v: string): Block => ({ type: "text", segments: [{ t: "text", v }] });
const math = (latex: string): Block => ({ type: "text", segments: [{ t: "math", latex }] });
const item = (number: number, over: Partial<ExamItem>): ExamItem => ({ number, type: "SINGLE_CHOICE", score: 0.5, content: { schema_version: 1, blocks: [text(`Đề ${number}`)] }, ...over });

function unzip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer);
  const files = new Map<string, string>();
  for (let at = 0; view.getUint32(at, true) === 0x04034b50; ) {
    const [packed, name] = [view.getUint32(at + 18, true), view.getUint16(at + 26, true)];
    const start = at + 30 + name;
    files.set(Buffer.from(bytes.slice(at + 30, start)).toString(), inflateRawSync(bytes.slice(start, start + packed)).toString("utf8"));
    at = start + packed;
  }
  return files;
}

test("a test becomes a Word file: numbered questions, options in columns, lists, tables, pictures, answers apart", async () => {
  const options = ["1", "2", "3", "4"].map((v, i) => ({ key: "ABCD"[i], blocks: [math(`x=${v}`)] }));
  const exam: Exam = {
    title: "Đề <1> & 2", description: "", minutes: 45, total: 1.5,
    sections: [{ title: "Phần I", items: [
      item(1, { content: { schema_version: 1, blocks: [text("Chọn"), { type: "math_block", latex: "\\frac{1}{2}" }], options }, key: { correct_option_keys: ["B"], solution_blocks: [math("a^2")] } }),
      item(2, { type: "ESSAY", content: { schema_version: 1, blocks: [
        { type: "list", ordered: true, items: [[{ t: "text", v: "ý" }]] }, { type: "table", header: [[{ t: "text", v: "x" }]], rows: [[[{ t: "math", latex: "1" }]]] },
        { type: "image", file_id: "pic", alt: "Hình" }, { type: "image", file_id: "gone", alt: "Mất" }] }, key: null }),
      item(3, { content: { schema_version: 1, blocks: [math("\\foo")] }, key: {} }),
    ] }],
  };
  const { bytes, notes } = await toDocx(exam, true, new Map([["pic", { bytes: new Uint8Array([1, 2, 3]), type: "png" as const, width: 100, height: 50 }]]));
  const files = unzip(bytes);
  for (const [name, xml] of files) if (/xml|rels/.test(name)) wellFormed(xml.replace(/<\?xml.*?\?>/, ""));
  const body = files.get("word/document.xml")!;
  assert.match(body, /Đề &lt;1&gt; &amp; 2/);
  assert.equal(body.match(/<w:gridCol w:w="2409"\/>/g)?.length, 4);
  assert.match(body, /<m:oMathPara>.*<m:f>/);
  assert.match(body, /pageBreakBefore.*Câu 1\. .*>B</s);
  assert.match(body, /r:embed="img0"/);
  assert.ok(files.has("word/media/image0.png"));
  assert.match(body, /\\foo/);
  assert.equal(notes.length, 3, notes.join("\n")); // the missing picture, the unreadable formula, the refused key
  assert.doesNotMatch(unzip((await toDocx(exam, false)).bytes).get("word/document.xml")!, /Đáp án và lời giải|Lời giải:/);
});

test("columns, answers and file names", () => {
  const with4 = (blocks: Block[]) => Array.from({ length: 4 }, () => ({ blocks }));
  assert.equal(columnsFor(with4([math("\\frac{1}{2}")])), 4);
  assert.equal(columnsFor(with4([text("Tam giác vuông cân tại A")])), 2);
  assert.equal(columnsFor(with4([text("x".repeat(60))])), 1);
  assert.equal(columnsFor(with4([{ type: "image", file_id: "1", alt: "a" }])), 1);
  assert.equal(answerText(item(1, { type: "TRUE_FALSE", key: { statement_truth: { a: true, b: false } } })), "a) Đúng; b) Sai");
  assert.equal(fileName('Đề 1/2: "A"?. '), "Đề 1 2 A");
});
