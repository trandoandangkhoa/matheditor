import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Block, Segment } from "./blocks.ts";
import { readDocx, toBlocks, UnreadableFile, unzip, wordNotes, type WordPicture } from "./docx-read.ts";
import { toDocx, zip } from "./docx.ts";
import type { Exam, ExamItem } from "./exam.ts";
import { APP_FORMULAS } from "./formula-library.ts";
import { lacking, splitQuestions, toStored } from "./question-split.ts";

const NS = 'xmlns:w="w" xmlns:m="m" xmlns:r="r" xmlns:o="o" xmlns:v="v"';
const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const r = (text: string, props = "") => `<w:r>${props && `<w:rPr>${props}</w:rPr>`}${text.split("\t").map((t) => `<w:t xml:space="preserve">${esc(t)}</w:t>`).join("<w:tab/>")}</w:r>`;
const p = (...runs: string[]) => `<w:p>${runs.map((x) => (x.startsWith("<") ? x : r(x))).join("")}</w:p>`;
const table = (...rows: string[][]) => `<w:tbl>${rows.map((row) => `<w:tr>${row.map((c) => `<w:tc>${c.startsWith("<") ? c : p(c)}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`;
const RED = '<w:color w:val="FF0000"/>', LINE = '<w:u w:val="single"/>', BOLD = "<w:b/>";
const docx = (body: string, more: [string, string | Uint8Array][] = []) => zip([["word/document.xml", `<?xml version="1.0"?><w:document ${NS}><w:body>${body}</w:body></w:document>`], ...more]);
const open = async (body: string, more?: [string, string | Uint8Array][]) => readDocx(await docx(body, more));
const split = async (...body: string[]) => splitQuestions((await open(body.join(""))).lines);
const plain = (blocks: Block[]) => blocks.map((b) => (b.type === "text" ? b.segments.map((s) => (s.t === "math" ? `$${s.latex}$` : s.v)).join("") : b.type === "math_block" ? `$$${b.latex}$$` : `[${b.type}]`)).join("|");
const right = (q: { options: { correct: boolean }[] }) => q.options.map((o, i) => (o.correct ? "ABCDEFGH"[i] : "")).join("");

const text = (v: string): Segment => ({ t: "text", v });
const math = (latex: string): Segment => ({ t: "math", latex });
const say = (...segments: (string | Segment)[]): Block[] => [{ type: "text", segments: segments.map((s) => (typeof s === "string" ? text(s) : s)) }];

test("a test exported to Word comes back the same, twice", async () => {
  const PNG = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  const options = (...all: Block[][]) => all.map((blocks, i) => ({ key: "ABCD"[i], blocks }));
  const items: Omit<ExamItem, "number">[] = [
    {
      type: "SINGLE_CHOICE", score: 0.25,
      content: { schema_version: 1, blocks: [...say("Nghiệm của ", math("x^{2}=4"), " là"), { type: "math_block", latex: "\\Delta =b^{2}-4ac" }], options: options(say(math("x=2")), say(math("x=\\pm 2")), say(math("x=-2")), say("Vô nghiệm")) },
      key: { correct_option_keys: ["B"], solution_blocks: say("Ta có ", math("\\frac{4}{2}=2"), ". Chọn B.") },
    },
    {
      type: "TRUE_FALSE", score: 1,
      content: { schema_version: 1, blocks: say("Xét các mệnh đề sau:"), statements: [say("Số 2 chẵn."), say("Số 3 chẵn."), say(math("\\sqrt{4}=2")), say(math("\\pi =3"))].map((blocks, i) => ({ key: "abcd"[i], blocks })) },
      key: { statement_truth: { a: true, b: false, c: true, d: false } },
    },
    { type: "SHORT_ANSWER", score: 0.5, content: { schema_version: 1, blocks: say("Tính ", math("\\int_{0}^{1}x\\,\\mathrm{d}x")) }, key: { accepted_answers: [{ value: "0.5", match: "NUMERIC", tolerance: 0.01 }] } },
    {
      type: "ESSAY", score: 2,
      content: {
        schema_version: 1,
        blocks: [
          { type: "text", segments: [text("Cho hình sau, "), { t: "bold", v: "chứng minh" }, { t: "text", v: " H" }, { t: "text", v: "2", marks: ["sub"] }] },
          { type: "image", file_id: "f1", alt: "Tam giác ABC", width_hint: 1, caption: "Hình 1" },
          { type: "list", ordered: true, items: [[text("AB vuông góc AC")], [math("BC=5")]] },
          { type: "list", ordered: false, items: [[text("một")], [text("hai")]] },
          { type: "table", rows: [[[math("x")], [text("1")]], [[math("y")], [text("2")]]] },
        ],
      },
      key: { grading_guide_blocks: say("Đúng hình: 0,5 điểm"), reference_solution_blocks: say("Xem sách"), solution_blocks: [...say("Bước 1"), { type: "math_block", latex: "a^{2}+b^{2}=c^{2}" }] },
    },
  ];
  const picture = { bytes: PNG, type: "png" as const, width: 1, height: 1 };
  let now = items;
  for (let round = 1; round <= 2; round++) {
    const exam: Exam = { title: "Đề thử", description: "", minutes: 45, total: 3.75, sections: [{ title: "", items: now.map((item, i) => ({ ...item, number: i + 1 })) }] };
    const file = await readDocx((await toDocx(exam, true, new Map([["f1", picture], ["word-picture-0", picture]]))).bytes);
    assert.deepEqual([file.report.failed, file.report.changed, wordNotes(file.report)], [0, 0, []]);
    const { questions, pictures, strayAnswers } = splitQuestions(file.lines);
    assert.deepEqual([questions.length, pictures.length, strayAnswers], [4, 1, 0]);
    assert.deepEqual(file.media.get(pictures[0].part), PNG);
    const back = questions.map((q) => ({ type: q.type, score: q.score!, ...toStored(q) }));
    const same = (value: unknown) => JSON.parse(JSON.stringify(value).replaceAll('"word-picture-0"', '"f1"'));
    back.forEach((q, i) => {
      assert.deepEqual(lacking(questions[i]), []);
      assert.deepEqual(same(q), JSON.parse(JSON.stringify({ type: items[i].type, score: items[i].score, content: items[i].content, answer_key: items[i].key })), `round ${round}, question ${i + 1}`);
    });
    now = back.map((q) => ({ type: q.type, score: q.score, content: q.content, key: q.answer_key }));
  }
});

test("formulas of the library survive Word: the second trip changes nothing more", async () => {
  const trip = async (all: string[]) => {
    const exam: Exam = { title: "", description: "", minutes: null, total: 1, sections: [{ title: "", items: all.map((latex, i) => ({ number: i + 1, type: "ESSAY", score: 1, content: { schema_version: 1, blocks: say("Xét ", math(latex), " nhé") } })) }] };
    const file = await readDocx((await toDocx(exam, false)).bytes);
    assert.equal(file.report.failed, 0);
    return splitQuestions(file.lines).questions.map((q) => (q.stem[0] as Extract<Block, { type: "text" }>).segments.flatMap((s) => (s.t === "math" ? [s.latex] : [])).join(" § "));
  };
  const all = APP_FORMULAS.map((f) => f.latex);
  const once = await trip(all);
  assert.equal(once.length, all.length);
  assert.ok(once.every((latex) => latex && !latex.includes("§")));
  assert.deepEqual(await trip(once), once);
});

test("options in one line, under one another, in a table; the right one underlined or in colour", async () => {
  const { questions } = await split(
    p(r("Câu 1: ", BOLD), "Giá trị của 1 + 1 là"), p(r("A. ", BOLD), "1\t", r("B. ", BOLD + LINE), "2\t", r("C. ", BOLD), "3\t", r("D. ", BOLD), "4"),
    p(r("Câu 2. ", BOLD), "Đường thẳng đi qua điểm B. Chọn câu đúng"), p("A. qua điểm B. và C"), p(r("B. đúng", RED)), p("C. ba"), p("D. bốn"),
    p("Câu 3 (0,5 điểm). Số nào lẻ?"), table(["A. 2", "B. 4"], ["C. 5", "D. 6"]), p("Đáp án: C"),
    p("Câu 4: Viết liền A. 1 B. 2 C. 3 D. 4"),
  );
  assert.deepEqual(questions.map((q) => [plain(q.stem), q.options.map((o) => plain(o.blocks)).join("/"), right(q), q.type]), [
    ["Giá trị của 1 + 1 là", "1/2/3/4", "B", "SINGLE_CHOICE"],
    ["Đường thẳng đi qua điểm B. Chọn câu đúng", "qua điểm B. và C/đúng/ba/bốn", "B", "SINGLE_CHOICE"],
    ["Số nào lẻ?", "2/4/5/6", "C", "SINGLE_CHOICE"],
    ["Viết liền", "1/2/3/4", "", "SINGLE_CHOICE"],
  ]);
  assert.equal(questions[2].score, 0.5);
  assert.deepEqual(lacking(questions[3]), ["Chưa chọn đáp án đúng."]);
});

test("the three parts of the 2025 graduation test, numbers starting again, and one key for all", async () => {
  const { questions, strayAnswers } = await split(
    p("PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn"), p("Câu 1. Một?"), p("A. a\tB. b\tC. c\tD. d"), p("Câu 2. Hai?"), p("A. a\tB. b\tC. c\tD. d"),
    p("PHẦN II. Câu trắc nghiệm đúng sai. Thí sinh trả lời từ câu 1 đến câu 2."), p("Câu 1. Cho hàm số"), p("a) Tăng"), p("b) Giảm"), p("c) Lẻ"), p("d) Chẵn"),
    p("PHẦN III. Câu trắc nghiệm trả lời ngắn"), p("Câu 1. Tính 2,5 + 3"), p("---- HẾT ----"), p("Giám thị không giải thích gì thêm."),
    p("ĐÁP ÁN VÀ HƯỚNG DẪN GIẢI"), p("PHẦN I"), table(["Câu", "1", "2"], ["Đáp án", "C", "D"]), p("PHẦN II"), table(["Câu 1", "ĐSSĐ"]), p("PHẦN III"), table(["Câu", "1", "2"], ["Đáp án", "5,5", "7"]),
  );
  assert.deepEqual(questions.map((q) => q.type), ["SINGLE_CHOICE", "SINGLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER"]);
  assert.deepEqual([right(questions[0]), right(questions[1]), questions[2].statements.map((s) => s.truth), questions[3].accepted], ["C", "D", [true, false, false, true], ["5,5"]]);
  assert.equal(plain(questions[3].stem), "Tính 2,5 + 3");
  assert.equal(strayAnswers, 1);
  assert.deepEqual(toStored(questions[3]).answer_key.accepted_answers, [{ value: "5.5", match: "NUMERIC" }]);
});

test("solutions beside each question, or all at the end", async () => {
  const beside = await split(p("Câu 1. Hỏi?"), p("A. 1\tB. 2"), p("Lời giải"), p("Vì thế."), p("Chọn B."), p("Câu 2. Giải phương trình"), p("a) x = 1"), p("b) x = 2"), p("Hướng dẫn giải: tự làm"));
  assert.deepEqual(beside.questions.map((q) => [q.type, right(q), plain(q.stem), plain(q.solution)]), [["SINGLE_CHOICE", "B", "Hỏi?", "Vì thế.|Chọn B."], ["ESSAY", "", "Giải phương trình|a) x = 1|b) x = 2", "tự làm"]]);
  const after = await split(p("Câu 1. Hỏi?"), p("A. 1\tB. 2"), p("Câu 2. Chứng minh"), p("HƯỚNG DẪN GIẢI"), p("Câu 1. Hỏi?"), p("A. 1\tB. 2"), p("Lời giải"), p("Rõ ràng. Chọn A."), p("Câu 2. Theo định lý."));
  assert.deepEqual(after.questions.map((q) => [right(q), plain(q.solution)]), [["A", "Rõ ràng. Chọn A."], ["", "Theo định lý."]]);
  const row = await split(p("Câu 1. Hỏi?"), p("A. 1\tB. 2"), p("Câu 2. Hỏi?"), p("A. 1\tB. 2"), p("BẢNG ĐÁP ÁN"), p("1.B 2.A"));
  assert.deepEqual(row.questions.map(right), ["B", "A"]);
});

test("a key that disagrees with the marks in the test is said, not hidden", async () => {
  const { questions } = await split(p("Câu 1. Hỏi?"), p(r("A. 1", RED)), p("B. 2"), p("BẢNG ĐÁP ÁN"), p("1.B 2.C"));
  assert.equal(right(questions[0]), "B");
  assert.equal(questions[0].doubts.length, 1);
});

test("numbers and letters that Word writes by itself", async () => {
  const numbering = `<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="Câu %1."/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="upperLetter"/><w:lvlText w:val="%2."/></w:lvl></w:abstractNum><w:num w:numId="5"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
  const item = (level: number, words: string) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="5"/></w:numPr></w:pPr>${r(words)}</w:p>`;
  const file = await open([item(0, "Một?"), item(1, "x"), item(1, "y"), item(0, "Hai?"), item(1, "z"), item(1, "t")].join(""), [["word/numbering.xml", numbering]]);
  assert.deepEqual(splitQuestions(file.lines).questions.map((q) => [q.number, plain(q.stem), q.options.map((o) => plain(o.blocks)).join("/")]), [[1, "Một?", "x/y"], [2, "Hai?", "z/t"]]);
});

test("formulas embedded by MathType are read, what is not is named", async () => {
  const saved = /const SAVED = "([^"]+)"/.exec(readFileSync(new URL("./mtef.test.ts", import.meta.url), "utf8"))![1];
  const { inflateRawSync } = await import("node:zlib");
  const object = (id: string) => `<w:r><w:object><v:shape style="width:20pt"/><o:OLEObject ProgID="Equation.DSMT4" r:id="${id}"/></w:object></w:r>`;
  const links = '<Relationships><Relationship Id="r1" Target="embeddings/oleObject1.bin"/><Relationship Id="r2" Target="embeddings/oleObject2.bin"/></Relationships>';
  const file = await open(p("Câu 1. Cho ", object("r1"), " và ", object("r2")), [["word/_rels/document.xml.rels", links], ["word/embeddings/oleObject1.bin", new Uint8Array(inflateRawSync(Buffer.from(saved, "base64")))], ["word/embeddings/oleObject2.bin", new Uint8Array(600)]]);
  assert.equal(plain(toBlocks(file.lines, [])), "Câu 1. Cho $(x)$ và [công thức MathType]");
  assert.deepEqual([file.report.equations, file.report.mathtype], [1, 1]);
  assert.equal(wordNotes(file.report).length, 1);
});

test("tracked changes, hidden text, symbols, LaTeX and dollar signs", async () => {
  const pictures: WordPicture[] = [];
  const file = await open([
    p('<w:ins><w:r><w:t>mới</w:t></w:r></w:ins><w:del><w:r><w:delText>cũ</w:delText></w:r></w:del>', r("ẩn", "<w:vanish/>"), '<w:r><w:sym w:font="Symbol" w:char="F061"/></w:r>'),
    p("Giá $5 và $10, còn $x^2$ là công thức"),
    p(r("x"), r("2", '<w:vertAlign w:val="superscript"/>')),
  ].join(""));
  assert.deepEqual(toBlocks(file.lines, pictures), [
    ...say("mớiα"), ...say("Giá $5 và $10, còn ", math("x^2"), " là công thức"),
    { type: "text", segments: [text("x"), { t: "text", v: "2", marks: ["sup"] }] },
  ]);
});

test("files that cannot be read say why; a bomb does not go off", async () => {
  const old = new Uint8Array(1024);
  old.set([0xd0, 0xcf, 0x11, 0xe0]);
  for (const [bytes, why] of [[old, /\.doc\)/], [new Uint8Array(50), /hỏng/], [await zip([["a.txt", "x"]]), /hỏng/]] as const) await assert.rejects(readDocx(bytes), (e) => e instanceof UnreadableFile && why.test(e.message));
  const bomb = await zip([["word/document.xml", new Uint8Array(60 * 1024 * 1024)], ["word/media/a", new Uint8Array(80 * 1024 * 1024)], ["word/media/b", new Uint8Array(80 * 1024 * 1024)]]);
  assert.ok(bomb.length < 1024 * 1024);
  await assert.rejects(unzip(bomb, () => true), /quá lớn/);
});