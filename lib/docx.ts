// A test as a Word file whose formulas Word can edit. Written by hand: the few parts a .docx needs are less than a library.
import type { Block, ImageBlock, Segment } from "./blocks.ts";
import { answerText, columnsFor, letterOf, type Exam, type ExamItem } from "./exam.ts";
import { escapeXml, toOmml } from "./omml.ts";

/** A picture ready for the file; `width` and `height` in pixels. */
export type Picture = { bytes: Uint8Array; type: "png" | "jpeg"; width: number; height: number };
export type DocxResult = { bytes: Uint8Array; notes: string[] };

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** A4 with margins of 2 cm, in twentieths of a point. */
const PAGE = { width: 11906, height: 16838, margin: 1134 };
const LINE = PAGE.width - 2 * PAGE.margin;
const EMU_PER_PIXEL = 9525;
const MAX_IMAGE = (LINE / 20 / 72) * 914400;

const MARKS: Record<string, string> = { bold: "<w:b/>", italic: "<w:i/>", underline: '<w:u w:val="single"/>', sub: '<w:vertAlign w:val="subscript"/>', sup: '<w:vertAlign w:val="superscript"/>' };

function textRun(text: string, marks: readonly string[] = [], extra = "") {
  // In the order the format asks for, whatever the order of the marks.
  const props = Object.keys(MARKS).filter((m) => marks.includes(m)).map((m) => MARKS[m]).join("") + extra;
  const lines = text.split("\n").map((line) => `<w:t xml:space="preserve">${escapeXml(line)}</w:t>`).join("<w:br/>");
  return `<w:r>${props && `<w:rPr>${props}</w:rPr>`}${lines}</w:r>`;
}
const paragraph = (inner: string, props = "") => `<w:p>${props && `<w:pPr>${props}</w:pPr>`}${inner}</w:p>`;
const jc = (align?: string) => (align ? `<w:jc w:val="${align}"/>` : "");

class Document {
  notes: string[] = [];
  private media: Picture[] = [];
  private lists = 0;
  private place = "";
  private pictures: Map<string, Picture>;

  constructor(pictures: Map<string, Picture>) {
    this.pictures = pictures;
  }

  private note(text: string) {
    const full = `${this.place}: ${text}`;
    if (!this.notes.includes(full)) this.notes.push(full);
  }

  /** Never silent: what cannot become a Word formula stays as its LaTeX, in red, and is reported. */
  private math(latex: string, display = false) {
    const done = toOmml(latex, display);
    if (!done) {
      this.note(`công thức chưa chuyển được, giữ nguyên mã LaTeX: ${latex.slice(0, 60)}`);
      return textRun(latex, [], '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:color w:val="C00000"/>');
    }
    if (done.notes.length) this.note(`Word không thể hiện được ${done.notes.join(", ")} trong công thức ${latex.slice(0, 60)}`);
    const omml = `<m:oMath>${done.omml}</m:oMath>`;
    return display ? `<m:oMathPara><m:oMathParaPr><m:jc m:val="center"/></m:oMathParaPr>${omml}</m:oMathPara>` : omml;
  }

  private inline(segments: Segment[]) {
    // Word centres a formula that is alone in its paragraph; a mark without width beside it keeps it in the line.
    const alone = segments.length > 0 && segments.every((s) => s.t === "math") ? textRun("\u200b") : "";
    return alone + segments.map((s) => (s.t === "math" ? this.math(s.latex) : textRun(s.v, s.t === "bold" ? ["bold"] : (s.marks ?? [])))).join("");
  }

  private image(block: ImageBlock) {
    const picture = this.pictures.get(block.file_id);
    if (!picture) {
      this.note("có hình chưa tải được, chỉ ghi mô tả");
      return paragraph(textRun(`[Hình: ${block.alt || "chưa có mô tả"}]`, ["italic"]), jc("center"));
    }
    let at = this.media.indexOf(picture);
    if (at < 0) at = this.media.push(picture) - 1;
    const wide = Math.min((block.width_hint && block.width_hint < picture.width ? block.width_hint : picture.width) * EMU_PER_PIXEL, MAX_IMAGE);
    const [cx, cy] = [Math.round(wide), Math.round((wide * picture.height) / picture.width)];
    const id = ++this.ids;
    const drawing = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Hình ${id}" descr="${escapeXml(block.alt ?? "")}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Hình ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img${at}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    return paragraph(drawing, `${block.caption ? "<w:keepNext/>" : ""}${jc("center")}`) + (block.caption ? paragraph(textRun(block.caption, ["italic"]), jc("center")) : "");
  }
  private ids = 0;

  private table(cells: string[][], { header = false, align, borders = true, widths }: { header?: boolean; align?: string; borders?: boolean; widths?: number[] } = {}) {
    const columns = Math.max(...cells.map((r) => r.length));
    const size = widths ?? Array.from({ length: columns }, () => Math.floor(LINE / columns));
    const edge = ["top", "left", "bottom", "right", "insideH", "insideV"].map((side) => `<w:${side} w:val="${borders ? "single" : "nil"}" w:sz="4" w:space="0" w:color="auto"/>`).join("");
    const rows = cells.map((row, r) => `<w:tr><w:trPr><w:cantSplit/>${header && r === 0 ? "<w:tblHeader/>" : ""}</w:trPr>${size.map((w, c) => `<w:tc><w:tcPr><w:tcW w:w="${borders ? 0 : w}" w:type="${borders ? "auto" : "dxa"}"/></w:tcPr>${row[c] || paragraph("")}</w:tc>`).join("")}</w:tr>`);
    // Drawn tables fit their text; option rows keep their columns.
    return `<w:tbl><w:tblPr><w:tblW w:w="${borders ? 0 : LINE}" w:type="${borders ? "auto" : "dxa"}"/>${jc(align)}<w:tblBorders>${edge}</w:tblBorders>${borders ? "" : '<w:tblLayout w:type="fixed"/>'}<w:tblCellMar><w:left w:w="${borders ? 108 : 0}" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${size.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${rows.join("")}</w:tbl>`;
  }

  /** `lead` ("Câu 1." or "A.") starts the first line; `props` go to each paragraph. */
  blocks(blocks: Block[] | undefined, lead = "", props = ""): string {
    let out = "";
    let pending = lead;
    const line = (inner: string, after = "", before = "") => {
      out += paragraph(pending + inner, before + props + after);
      pending = "";
    };
    for (const block of blocks ?? []) {
      if (block.type === "text") line(this.inline(block.segments), jc(block.align));
      // Beside "A." a formula stays on the line of its letter.
      else if (block.type === "math_block") line(this.math(block.latex, !pending));
      else {
        if (pending) line("", "", props.includes("keepNext") ? "" : "<w:keepNext/>");
        if (block.type === "image") out += this.image(block);
        else if (block.type === "list") {
          const number = block.ordered ? 10 + this.lists++ : 1;
          out += block.items.map((item) => paragraph(this.inline(item), `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${number}"/></w:numPr>`)).join("");
        } else if (block.type === "table") {
          const rows = [...(block.header ? [block.header] : []), ...block.rows];
          // Word joins two tables that touch, and wants a paragraph after the last.
          out += this.table(rows.map((r, i) => r.map((cell) => paragraph(this.inline(block.header && i === 0 ? cell.map((s) => (s.t === "text" ? { ...s, marks: [...new Set(["bold" as const, ...(s.marks ?? [])])] } : s)) : cell), jc(block.align)))), { header: !!block.header, align: block.align }) + paragraph("");
        } else this.note(`bỏ qua một phần nội dung không rõ loại (${(block as { type: string }).type})`);
      }
    }
    if (pending) line("");
    return out;
  }

  item(item: ExamItem) {
    this.place = `Câu ${item.number}`;
    const { content, type } = item;
    let out = this.blocks(content.blocks, textRun(`Câu ${item.number}. `, ["bold"]) + textRun(`(${item.score.toLocaleString("vi-VN")} điểm) `), `${content.options?.length || content.statements?.length ? "<w:keepNext/>" : ""}<w:keepLines/>`);
    const letter = (key: string) => textRun(`${letterOf(type, key)} `, ["bold"]);
    if (content.options?.length) {
      const n = columnsFor(content.options);
      const cells = content.options.map((o) => this.blocks(o.blocks, letter(o.key)));
      if (n === 1) out += cells.join("");
      else {
        const rows = Array.from({ length: Math.ceil(cells.length / n) }, (_, r) => Array.from({ length: n }, (_, c) => cells[r * n + c] ?? ""));
        out += this.table(rows, { borders: false, widths: Array.from({ length: n }, () => Math.floor(LINE / n)) }) + paragraph("", '<w:spacing w:before="0" w:after="0" w:line="120" w:lineRule="exact"/>');
      }
    }
    for (const s of content.statements ?? []) out += this.blocks(s.blocks, letter(s.key));
    if (type === "FILL_IN" || type === "SHORT_ANSWER") out += paragraph(textRun("Trả lời: ………………………………………"));
    return out;
  }

  answer(item: ExamItem) {
    this.place = `Đáp án câu ${item.number}`;
    let out = paragraph(textRun(`Câu ${item.number}. `, ["bold"]) + textRun(answerText(item)), item.key?.solution_blocks?.length ? "<w:keepNext/>" : "");
    if (item.key === null) this.note("không có quyền xem đáp án");
    if (item.key?.grading_guide_blocks?.length) out += this.blocks(item.key.grading_guide_blocks, textRun("Hướng dẫn chấm: ", ["italic"]));
    if (item.key?.reference_solution_blocks?.length) out += this.blocks(item.key.reference_solution_blocks, textRun("Bài giải mẫu: ", ["italic"]));
    if (item.key?.solution_blocks?.length) out += this.blocks(item.key.solution_blocks, textRun("Lời giải: ", ["italic"]));
    return out;
  }

  exam(exam: Exam, answers: boolean) {
    const items = exam.sections.flatMap((s) => s.items);
    const facts = [`${items.length} câu`, `${exam.total.toLocaleString("vi-VN")} điểm`, ...(exam.minutes ? [`Thời gian làm bài: ${exam.minutes} phút`] : [])].join(" · ");
    let out = paragraph(textRun(exam.title), '<w:pStyle w:val="Title"/>') + paragraph(textRun(facts), jc("center"))
      + paragraph(textRun("Họ và tên: ……………………………………………………   Lớp: ……………"), '<w:spacing w:before="120" w:after="120"/>');
    if (exam.description) out += paragraph(textRun(exam.description, ["italic"]));
    for (const section of exam.sections) {
      if (section.title) out += paragraph(textRun(section.title), '<w:pStyle w:val="Heading1"/>');
      out += section.items.map((i) => this.item(i)).join("");
    }
    if (answers) out += paragraph(textRun("Đáp án và lời giải"), '<w:pStyle w:val="Heading1"/><w:pageBreakBefore/>') + items.map((i) => this.answer(i)).join("");
    return out;
  }

  parts(body: string): [string, string | Uint8Array][] {
    const level = (format: string, text: string) => `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="567" w:hanging="283"/></w:pPr></w:lvl>`;
    const style = (id: string, name: string, props: string, run: string) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${props}</w:pPr><w:rPr>${run}</w:rPr></w:style>`;
    const relation = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
    const font = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/>';
    const field = (code: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const file = (p: Picture, i: number) => `media/image${i}.${p.type}`;
    return [
      ["[Content_Types].xml", `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${[["document", "document.main"], ["styles", "styles"], ["numbering", "numbering"], ["settings", "settings"], ["footer1", "footer"]].map(([name, kind]) => `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`).join("")}</Types>`],
      ["_rels/.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relation("r1", "officeDocument", "word/document.xml")}</Relationships>`],
      ["word/_rels/document.xml.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relation("r1", "styles", "styles.xml")}${relation("r2", "numbering", "numbering.xml")}${relation("r3", "settings", "settings.xml")}${relation("r4", "footer", "footer1.xml")}${this.media.map((p, i) => relation(`img${i}`, "image", file(p, i))).join("")}</Relationships>`],
      ["word/document.xml", `${HEAD}<w:document ${NS}><w:body>${body}<w:sectPr><w:footerReference w:type="default" r:id="r4"/><w:pgSz w:w="${PAGE.width}" w:h="${PAGE.height}"/><w:pgMar w:top="${PAGE.margin}" w:right="${PAGE.margin}" w:bottom="${PAGE.margin}" w:left="${PAGE.margin}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`],
      ["word/styles.xml", `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="40" w:after="40" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${style("Title", "Title", '<w:spacing w:before="0" w:after="120"/><w:jc w:val="center"/>', '<w:b/><w:sz w:val="32"/>')}${style("Heading1", "heading 1", '<w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/>', '<w:b/><w:sz w:val="26"/>')}</w:styles>`],
      ["word/numbering.xml", `${HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>${level("bullet", "•")}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>${level("decimal", "%1.")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${Array.from({ length: this.lists }, (_, i) => `<w:num w:numId="${10 + i}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join("")}</w:numbering>`],
      ["word/settings.xml", `${HEAD}<w:settings ${NS}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><m:mathPr><m:mathFont m:val="Cambria Math"/><m:defJc m:val="centerGroup"/></m:mathPr></w:settings>`],
      ["word/footer1.xml", `${HEAD}<w:ftr ${NS}>${paragraph(`${textRun("Trang ")}${field("PAGE")}${textRun("/")}${field("NUMPAGES")}`, jc("center"))}</w:ftr>`],
      ...this.media.map((p, i): [string, Uint8Array] => [`word/${file(p, i)}`, p.bytes]),
    ];
  }
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});
function crc32(bytes: Uint8Array) {
  let c = ~0;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

/** A zip archive, deflated by the browser's own CompressionStream. */
export async function zip(parts: [string, string | Uint8Array][]) {
  const encoder = new TextEncoder();
  const files = await Promise.all(parts.map(async ([name, data]) => {
    const raw = typeof data === "string" ? encoder.encode(data) : data;
    const packed = new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
    return { name: encoder.encode(name), raw, packed, crc: crc32(raw) };
  }));
  const size = files.reduce((sum, f) => sum + 76 + 2 * f.name.length + f.packed.length, 22);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let at = 0;
  const put = (...fields: [2 | 4, number][]) => {
    for (const [bytes, value] of fields) {
      if (bytes === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
      at += bytes;
    }
  };
  const add = (bytes: Uint8Array) => {
    out.set(bytes, at);
    at += bytes.length;
  };
  // Version 2.0, names in UTF-8, deflate, 1 January 2000: the date of the file itself is what counts.
  const about = (f: (typeof files)[number]): [2 | 4, number][] => [[2, 20], [2, 0x800], [2, 8], [2, 0], [2, 0x2821], [4, f.crc], [4, f.packed.length], [4, f.raw.length], [2, f.name.length], [2, 0]];
  const offsets = files.map((f) => {
    const start = at;
    put([4, 0x04034b50], ...about(f));
    add(f.name);
    add(f.packed);
    return start;
  });
  const directory = at;
  files.forEach((f, i) => {
    put([4, 0x02014b50], [2, 20], ...about(f), [2, 0], [2, 0], [2, 0], [4, 0], [4, offsets[i]]);
    add(f.name);
  });
  put([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, at - directory], [4, directory], [2, 0]);
  return out;
}

export async function toDocx(exam: Exam, answers: boolean, pictures = new Map<string, Picture>()): Promise<DocxResult> {
  const document = new Document(pictures);
  const body = document.exam(exam, answers);
  return { bytes: await zip(document.parts(body)), notes: document.notes };
}
