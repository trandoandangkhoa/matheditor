import assert from "node:assert/strict";
import test from "node:test";
import { getSchema } from "@tiptap/core";
import katex from "katex";
import type { Block, Segment } from "./blocks.ts";
import { FORMULA_GROUPS } from "./formula-templates.ts";
import { fromDoc, isSupported, tidyTable, toDoc, type DocNode } from "./question-doc.ts";
import { questionExtensions } from "./question-schema.ts";

const schema = getSchema(questionExtensions());
/** Through the editor's real schema, as a field does: load, check, read back. */
const trip = (blocks: Block[]) => {
  const document = schema.nodeFromJSON(toDoc(blocks));
  document.check();
  return fromDoc(document.toJSON());
};
const text = (...segments: Segment[]): Block => ({ type: "text", segments });
const plain = (v: string): Segment => ({ t: "text", v });

test("every kind of block and mark comes back unchanged", () => {
  const blocks: Block[] = [
    text(plain("Cho "), { t: "math", latex: "x^2" }, { t: "bold", v: " đậm " }, { t: "text", v: "nghiêng", marks: ["italic"] },
      { t: "text", v: "cả", marks: ["bold", "italic", "underline"] }, { t: "text", v: "2", marks: ["sub"] }, { t: "text", v: "3", marks: ["bold", "sup"] }),
    { type: "text", segments: [plain("giữa")], align: "center" },
    { type: "text", segments: [plain("phải")], align: "right" },
    { type: "math_block", latex: "\\int_0^1 x" },
    { type: "image", file_id: "a", alt: "Hình a", caption: "Chú thích", width_hint: 300, url: "https://x/a", url_expires_at: "t" },
    { type: "image", file_id: "b", alt: "Hình b", drawing: { kind: "graph", functions: ["x^2"] } },
    { type: "list", ordered: false, items: [[plain("một")], [{ t: "math", latex: "y" }]] },
    { type: "list", ordered: true, items: [[{ t: "bold", v: "hai" }]] },
    { type: "table", header: [[plain("x")], []], rows: [[[{ t: "math", latex: "1" }], [plain("a\nb")]]] },
    { type: "table", rows: [[[plain("không tiêu đề")], []], [[plain("hàng ngắn")]]], align: "center" },
  ];
  assert.deepEqual(trip(blocks), blocks);
});

test("content of older questions comes back unchanged", () => {
  const blocks: Block[] = [
    text(plain("Dòng một\nDòng hai "), { t: "bold", v: "đậm\nhai dòng" }, plain("  ")),
    { type: "math_block", latex: "x=\\pm 2" },
    text(plain("Kết luận.")),
    { type: "table", rows: [[[plain("1")]]] },
    { type: "table", header: [[plain("h")]], rows: [[[plain("1")]]] },
  ];
  assert.deepEqual(trip(blocks), blocks);
  assert.deepEqual(trip([]), []);
});

test("bold alone is always the bold segment, other marks keep the API's order", () => {
  assert.deepEqual(trip([text({ t: "text", v: "a", marks: ["bold"] })]), [text({ t: "bold", v: "a" })]);
  const doc: DocNode = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a", marks: [{ type: "superscript" }, { type: "italic" }] }] }] };
  assert.deepEqual(fromDoc(doc), [text({ t: "text", v: "a", marks: ["italic", "sup"] })]);
  // Neighbours with the same marks become one segment.
  assert.deepEqual(trip([text(plain("a"), plain("b"), { t: "bold", v: "c" }, { t: "bold", v: "d" })]), [text(plain("ab"), { t: "bold", v: "cd" })]);
});

test("subscript and superscript exclude each other", () => {
  assert.equal(schema.marks.subscript.excludes(schema.marks.superscript), true);
  assert.equal(schema.marks.superscript.excludes(schema.marks.subscript), true);
});

test("empty paragraphs and list items are dropped", () => {
  const paragraph = (value?: string): DocNode => ({ type: "paragraph", ...(value ? { content: [{ type: "text", text: value }] } : {}) });
  const item = (value?: string): DocNode => ({ type: "listItem", content: [paragraph(value)] });
  assert.deepEqual(fromDoc({ type: "doc", content: [paragraph(), paragraph(" "), paragraph(), { type: "bulletList", content: [item(), item("a")] }, { type: "orderedList", content: [item()] }] }),
    [text(plain(" ")), { type: "list", ordered: false, items: [[plain("a")]] }]);
});

test("a line break in the editor is a newline, and stays inside its run", () => {
  const bold = { marks: [{ type: "bold" }] };
  assert.deepEqual(fromDoc({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a", ...bold }, { type: "hardBreak", ...bold }, { type: "text", text: "b", ...bold }] }] }),
    [text({ t: "bold", v: "a\nb" })]);
});

test("merged cells become empty cells and the paragraphs of a cell become lines", () => {
  const cell = (value: string, attrs = {}): DocNode => ({ type: "tableCell", attrs, content: [{ type: "paragraph", content: [{ type: "text", text: value }] }] });
  const table: DocNode = {
    type: "table",
    content: [
      { type: "tableRow", content: [cell("a", { rowspan: 2 }), cell("b", { colspan: 2 })] },
      { type: "tableRow", content: [{ type: "tableCell", content: [...cell("c").content!, ...cell("d").content!] }, cell("e")] },
    ],
  };
  assert.deepEqual(fromDoc({ type: "doc", content: [table] }), [
    { type: "table", rows: [[[plain("a")], [plain("b")], []], [[], [plain("c\nd")], [plain("e")]]] },
  ]);
  const tidy = schema.nodeFromJSON(tidyTable(table));
  tidy.check();
  tidy.descendants((n) => void (n.type.name === "tableCell" && assert.equal(n.childCount, 1)));
});

test("content this editor would lose is recognised", () => {
  assert.equal(isSupported([text(plain("a")), { type: "table", rows: [[[plain("a")]]] }]), true);
  assert.equal(isSupported([{ type: "graph" } as unknown as Block]), false);
  assert.equal(isSupported([text({ t: "link", v: "a" } as unknown as Segment)]), false);
});

test("every formula template is something KaTeX renders", () => {
  for (const [name, , latex] of FORMULA_GROUPS.flatMap((g) => g.items)) {
    const filled = latex.replaceAll("#@", "x").replaceAll("#?", "y");
    assert.doesNotThrow(() => katex.renderToString(`x ${filled}`, { throwOnError: true }), name);
  }
});
