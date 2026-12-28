import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { getSchema } from "@tiptap/core";
import type { DocNode } from "./doc-nodes.ts";
import { documentExtensions } from "./doc-schema.ts";
import { readDocx, toNodes } from "./docx-read.ts";
import { toDocx } from "./docx.ts";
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

const text = (value: string, ...marks: NonNullable<DocNode["marks"]>): DocNode => ({ type: "text", text: value, ...(marks.length ? { marks } : {}) });
const math = (latex: string): DocNode => ({ type: "mathInline", attrs: { latex } });
const p = (content: DocNode[], attrs?: DocNode["attrs"]): DocNode => ({ type: "paragraph", ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) });
const item = (...content: DocNode[]): DocNode => ({ type: "listItem", content });
const cell = (type: string, ...content: DocNode[]): DocNode => ({ type, content });
const look = (attrs: Record<string, unknown>) => ({ type: "textStyle", attrs });
const schema = getSchema(documentExtensions());

const WHOLE: DocNode[] = [
  { type: "title", attrs: { textAlign: "center" }, content: [text("Đề <1> & 2")] },
  { type: "heading", attrs: { level: 2 }, content: [text("Phần I")] },
  p([text("Cho "), math("x^{2}"), text(" đậm", { type: "bold" }), text("cả", look({ color: "#ff0000", size: 18, font: "Arial" }), { type: "italic" }, { type: "strike" }, { type: "underline" }), text("2", { type: "subscript" })], { textAlign: "justify", lineHeight: 1.5 }),
  p([text("một\tcột"), { type: "hardBreak" }, text("nền", look({ background: "#ffff00" }))], { indent: 2 }),
  p([]),
  { type: "mathBlock", attrs: { latex: "\\frac{1}{2}" } },
  { type: "bulletList", content: [item(p([text("a")]), { type: "orderedList", content: [item(p([text("b")])), item(p([text("c")]))] }), item(p([text("d")]))] },
  { type: "orderedList", attrs: { start: 3 }, content: [item(p([text("ba")])), item(p([text("bốn")]))] },
  { type: "picture", attrs: { file_id: "word-picture-0", alt: "Hình", width_hint: 80, caption: "Hình 1" } },
  { type: "picture", attrs: { file_id: "word-picture-1", alt: "", width_hint: 100, textAlign: "right" } },
  { type: "horizontalRule" },
  { type: "table", content: [{ type: "tableRow", content: [cell("tableCell", p([text("x")], { textAlign: "center" }), p([text("y")])), cell("tableCell", p([math("1")]))] }] },
  p([text("hết")]),
  { type: "pageBreak" },
  p([text("trang hai")]),
];
const picture = { bytes: new Uint8Array([1, 2, 3]), type: "png" as const, width: 100, height: 50 };

test("a document goes out to Word and comes back the same", async () => {
  schema.nodeFromJSON({ type: "doc", content: WHOLE }).check();
  const paper = { width: 297, height: 210, margins: { top: 20, right: 15, bottom: 20, left: 30 } };
  const { bytes, notes } = await toDocx({ type: "doc", content: WHOLE }, new Map([["word-picture-0", picture], ["word-picture-1", { ...picture }]]), paper);
  assert.deepEqual(notes, []);
  for (const [name, xml] of unzip(bytes)) if (/xml|rels/.test(name)) wellFormed(xml.replace(/<\?xml.*?\?>/, ""));
  const file = await readDocx(bytes);
  assert.deepEqual(file.paper, paper);
  const { content, pictures } = toNodes(file.lines);
  assert.deepEqual(content, WHOLE);
  assert.equal(pictures.length, 2);
  schema.nodeFromJSON({ type: "doc", content }).check();
});

test("what Word cannot hold is said, never dropped in silence", async () => {
  const { bytes, notes } = await toDocx({ type: "doc", content: [p([math("\\foo")]), { type: "picture", attrs: { file_id: "gone", alt: "Mất" } }, { type: "table", content: [{ type: "tableRow", content: [cell("tableHeader", p([text("h")]))] }] }] });
  const body = unzip(bytes).get("word/document.xml")!;
  assert.match(body, /\\foo/);
  assert.match(body, /\[Hình: Mất\]/);
  assert.match(body, /<w:tblHeader\/>.*<w:b\/>.*<\/w:tbl><w:p>/);
  assert.equal(notes.length, 2, notes.join("\n"));
});
