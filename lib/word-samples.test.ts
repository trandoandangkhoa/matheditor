import assert from "node:assert/strict";
import { test } from "node:test";
import { getSchema } from "@tiptap/core";
import { nodesOf, type DocNode } from "./doc-nodes.ts";
import { documentExtensions } from "./doc-schema.ts";
import { readDocx, toNodes, wordNotes } from "./docx-read.ts";
import { toDocx } from "./docx.ts";
import { sampleFile, wordSamples } from "./word-samples.ts";

const schema = getSchema(documentExtensions());
/** All that can be read in a document, formulas between dollar signs, without gaps. */
const plain = (node: DocNode): string => (node.type === "mathInline" || node.type === "mathBlock" ? `$${node.attrs!.latex}$` : (node.text ?? "") + (node.content ?? []).map(plain).join("") + (node.type === "picture" ? (node.attrs!.caption ?? "") : ""));
const tight = (text: string) => text.replace(/\s/g, "");

for (const sample of await wordSamples())
  test(`${sample.file}: ${sample.title}`, async () => {
    const file = await readDocx(await sampleFile(sample));
    const { content, pictures } = toNodes(file.lines);
    const doc: DocNode = { type: "doc", content };
    schema.nodeFromJSON(doc).check();

    // The text of each question, as word-samples.ts writes it, stands in the document.
    const all = tight(plain(doc));
    for (const line of sample.want) {
      const [, stem = ""] = line.split("|").map((x) => x.trim());
      for (const piece of stem.split("¶")) if (piece && !/^\[|\[hình/.test(piece)) assert.ok(all.includes(tight(piece.replace(/^\$\$(.*)\$\$$/, "$$$1$$"))), `${piece} in ${all}`);
    }
    const notes = wordNotes(file.report);
    assert.equal(notes.length, sample.notes?.length ?? 0, notes.join(" "));
    sample.notes?.forEach((n) => assert.ok(notes.some((x) => x.includes(n)), `${n} in ${notes.join(" ")}`));

    // Out to Word and in again: what was read stays as it is.
    const picture = { bytes: new Uint8Array([1]), type: "png" as const, width: 5000, height: 10 };
    const made = await toDocx(doc, new Map(nodesOf(doc, "picture").map((n) => [String(n.attrs!.file_id), { ...picture }])));
    assert.deepEqual(made.notes, []);
    const again = toNodes((await readDocx(made.bytes)).lines);
    assert.equal(again.pictures.length, pictures.length);
    assert.equal(tight(plain({ type: "doc", content: again.content })), all);
  });
