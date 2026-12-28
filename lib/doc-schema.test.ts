import assert from "node:assert/strict";
import test from "node:test";
import { getSchema } from "@tiptap/core";
import katex from "katex";
import { tidyTable, type DocNode } from "./doc-nodes.ts";
import { documentExtensions, fontName, toHex } from "./doc-schema.ts";
import { FORMULA_GROUPS } from "./formula-templates.ts";
import { SAMPLE } from "./sample-doc.ts";

const schema = getSchema(documentExtensions());

test("subscript and superscript exclude each other", () => {
  assert.equal(schema.marks.subscript.excludes(schema.marks.superscript), true);
  assert.equal(schema.marks.superscript.excludes(schema.marks.subscript), true);
});

test("merged cells become empty cells, rows get one length, and a cell keeps its paragraphs", () => {
  const cell = (value: string, attrs = {}): DocNode => ({ type: "tableCell", attrs, content: [{ type: "paragraph", content: [{ type: "text", text: value }] }] });
  const table: DocNode = {
    type: "table",
    content: [
      { type: "tableRow", content: [cell("a", { rowspan: 2 }), cell("b", { colspan: 2 })] },
      { type: "tableRow", content: [{ type: "tableCell", content: [...cell("c").content!, ...cell("d").content!] }] },
    ],
  };
  const tidy = schema.nodeFromJSON(tidyTable(table));
  tidy.check();
  const told: string[][] = [];
  tidy.forEach((row) => {
    const cells: string[] = [];
    row.forEach((c) => void cells.push(c.textBetween(0, c.content.size, "|")));
    told.push(cells);
  });
  assert.deepEqual(told, [["a", "b", ""], ["", "c|d", ""]]);
});

test("colours and fonts of a pasted page are taken only in a form that is safe to write", () => {
  assert.equal(toHex("rgb(255, 0, 10)"), "#ff000a");
  assert.equal(toHex("red"), "#ff0000");
  for (const none of ["", "black", "rgb(0,0,0)", "rgba(1,2,3,0)", "windowtext", "url(x)"]) assert.equal(toHex(none), null, none);
  assert.equal(fontName('"Times New Roman", serif'), "Times New Roman");
  for (const none of ["", "Symbol", 'a";background:url(x)', "KaTeX_Main"]) assert.equal(fontName(none), null, none);
});

test("every formula template is something KaTeX renders", () => {
  for (const [name, , latex] of FORMULA_GROUPS.flatMap((g) => g.items)) {
    const filled = latex.replaceAll("#@", "x").replaceAll("#?", "y");
    assert.doesNotThrow(() => katex.renderToString(`x ${filled}`, { throwOnError: true }), name);
  }
});

test("the first document a visitor sees fits the editor, and its formulas are right", () => {
  const doc = schema.nodeFromJSON(SAMPLE);
  doc.check();
  doc.descendants((n) => void (n.type.name.startsWith("math") && assert.doesNotThrow(() => katex.renderToString(n.attrs.latex, { throwOnError: true }))));
});
