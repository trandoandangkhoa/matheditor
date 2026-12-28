import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block, Segment } from "./blocks.ts";
import { readDocx, wordNotes, type WordPicture } from "./docx-read.ts";
import { toDocx } from "./docx.ts";
import { lacking, splitQuestions, toStored, type Found } from "./question-split.ts";
import { sampleFile, wordSamples } from "./word-samples.ts";

const inline = (segments: Segment[]) => segments.map((s) => (s.t === "math" ? `$${s.latex}$` : s.v)).join("");
function plain(blocks: Block[], pictures: WordPicture[]) {
  return blocks.map((b) => {
    if (b.type === "text") return inline(b.segments);
    if (b.type === "math_block") return `$$${b.latex}$$`;
    if (b.type === "list") return b.items.map(inline).join(";");
    if (b.type === "table") return `[bảng: ${b.rows.map((row) => row.map(inline).join(",")).join(";")}]`;
    const about = [b.alt, b.caption].filter(Boolean).join("; ");
    return `[hình${pictures[Number(b.file_id.split("-").at(-1))].crop ? " cắt" : ""}${about && `: ${about}`}]`;
  }).filter((x) => x.trim()).join("¶");
}

/** A question in one line, as word-samples.ts writes what it wants. */
function tell(q: Found, pictures: WordPicture[]) {
  const right = q.options.length ? q.options.map((o, i) => (o.correct ? "ABCDEFGH"[i] : "")).join("") : q.statements.map((s) => (s.truth === null ? "?" : s.truth ? "Đ" : "S")).join("") || q.accepted.join(";");
  const show = (blocks: Block[]) => plain(blocks, pictures);
  const last = q.doubts.length ? "nghi ngờ" : lacking(q).length ? "thiếu" : show(q.guide);
  return [`${q.number} ${q.type} ${right}`.trim(), show(q.stem), [...q.options, ...q.statements].map((o) => show(o.blocks)).join(" / "), show(q.solution), last].join(" | ").replace(/( \|)+\s*$/, "");
}
const tidy = (line: string) => line.replace(/\s*\|\s*/g, " | ").replace(/( \|)+\s*$/, "").replace(/( \| )+$/, "").trim();

for (const sample of await wordSamples())
  test(`${sample.file}: ${sample.title}`, async () => {
    const file = await readDocx(await sampleFile(sample));
    const { questions, pictures } = splitQuestions(file.lines);
    assert.deepEqual(questions.map((q) => tidy(tell(q, pictures))), sample.want.map(tidy));
    const notes = wordNotes(file.report);
    assert.equal(notes.length, sample.notes?.length ?? 0, notes.join(" "));
    sample.notes?.forEach((n) => assert.ok(notes.some((x) => x.includes(n)), `${n} in ${notes.join(" ")}`));

    // Out to Word and in again: what was read stays as it is.
    const whole = questions.filter((q) => !lacking(q).length);
    if (!whole.length) return;
    const picture = { bytes: new Uint8Array([1]), type: "png" as const, width: 5000, height: 10 };
    const items = whole.map((q, i) => ({ number: i + 1, type: q.type, score: 1, content: toStored(q).content, key: toStored(q).answer_key }));
    const made = await toDocx({ title: "Đề", description: "", minutes: null, total: 1, sections: [{ title: "", items }] }, true, new Map(pictures.map((_, i) => [`word-picture-${i}`, picture])));
    assert.deepEqual(made.notes, []);
    const again = splitQuestions((await readDocx(made.bytes)).lines);
    const clean = (q: Found) => JSON.stringify(toStored(q)).replace(/"file_id":"[^"]+"/g, "");
    assert.deepEqual(again.questions.map((q) => [q.type, clean(q)]), whole.map((q) => [q.type, clean(q)]));
  });
