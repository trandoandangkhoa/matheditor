// A document as a Word file whose formulas Word can edit. Written by hand: the few parts a .docx needs are less than a library.
import { DEFAULT_FONT, PAPER, SIZES, type DocNode, type Look, type Paper } from "./doc-nodes.ts";
import { escapeXml, toOmml } from "./omml.ts";

/** A picture ready for the file; `width` and `height` in pixels. */
export type Picture = { bytes: Uint8Array; type: "png" | "jpeg"; width: number; height: number };
export type DocxResult = { bytes: Uint8Array; notes: string[] };

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** Millimetres in twentieths of a point, the measure of Word. */
const twips = (mm: number) => Math.round((mm / 25.4) * 1440);
const EMU_PER_PIXEL = 9525, EMU_PER_TWIP = 635;
const LEVELS = 9;

const fonts = (name: string) => `<w:rFonts w:ascii="${escapeXml(name)}" w:hAnsi="${escapeXml(name)}" w:cs="${escapeXml(name)}" w:eastAsia="${escapeXml(name)}"/>`;
const size = (points: number) => `<w:sz w:val="${Math.round(points * 2)}"/><w:szCs w:val="${Math.round(points * 2)}"/>`;
const hex = (color: string) => color.replace("#", "").toUpperCase();

/** What a run looks like, in the order the format asks for. */
function runProps(marks: DocNode["marks"] = []) {
  const has = (type: string) => marks.some((m) => m.type === type);
  const look = (marks.find((m) => m.type === "textStyle")?.attrs ?? {}) as Look;
  return [
    look.font && fonts(look.font), has("bold") && "<w:b/>", has("italic") && "<w:i/>", has("strike") && "<w:strike/>",
    look.color && `<w:color w:val="${hex(look.color)}"/>`, look.size && size(look.size), has("underline") && '<w:u w:val="single"/>',
    look.background && `<w:shd w:val="clear" w:color="auto" w:fill="${hex(look.background)}"/>`,
    has("subscript") && '<w:vertAlign w:val="subscript"/>', has("superscript") && '<w:vertAlign w:val="superscript"/>',
  ].filter(Boolean).join("");
}
function textRun(text: string, props = "") {
  const pieces = text.split(/([\t\n])/).map((t) => (t === "\t" ? "<w:tab/>" : t === "\n" ? "<w:br/>" : t && `<w:t xml:space="preserve">${escapeXml(t)}</w:t>`)).join("");
  return `<w:r>${props && `<w:rPr>${props}</w:rPr>`}${pieces}</w:r>`;
}
const paragraph = (inner: string, props = "") => `<w:p>${props && `<w:pPr>${props}</w:pPr>`}${inner}</w:p>`;
const jc = (align?: unknown) => (align ? `<w:jc w:val="${align === "justify" ? "both" : align}"/>` : "");

class Document {
  notes: string[] = [];
  private media: Picture[] = [];
  /** Each numbered list is a list of its own: the level it stands on and the number it starts from. */
  private lists: { level: number; start: number }[] = [];
  private pictures: Map<string, Picture>;
  private ids = 0;
  private paper: Paper;
  /** The width of the text. */
  private line: number;

  constructor(pictures: Map<string, Picture>, paper: Paper) {
    this.pictures = pictures;
    this.paper = paper;
    this.line = twips(paper.width - paper.margins.left - paper.margins.right);
  }

  private note(text: string) {
    if (!this.notes.includes(text)) this.notes.push(text);
  }

  /** Never silent: what cannot become a Word formula stays as its LaTeX, in red, and is reported. */
  private math(latex: string, display = false) {
    const done = toOmml(latex, display);
    if (!done) {
      this.note(`công thức chưa chuyển được, giữ nguyên mã LaTeX: ${latex.slice(0, 60)}`);
      return textRun(latex, '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:color w:val="C00000"/>');
    }
    if (done.notes.length) this.note(`Word không thể hiện được ${done.notes.join(", ")} trong công thức ${latex.slice(0, 60)}`);
    const omml = `<m:oMath>${done.omml}</m:oMath>`;
    return display ? `<m:oMathPara><m:oMathParaPr><m:jc m:val="center"/></m:oMathParaPr>${omml}</m:oMathPara>` : omml;
  }

  private inline(nodes: DocNode[] = []) {
    // Word centres a formula that is alone in its paragraph; a mark without width beside it keeps it in the line.
    const alone = nodes.length > 0 && nodes.every((n) => n.type === "mathInline") ? textRun("\u200b") : "";
    return alone + nodes.map((n) => (n.type === "mathInline" ? this.math(String(n.attrs?.latex ?? "")) : textRun(n.type === "hardBreak" ? "\n" : (n.text ?? ""), runProps(n.marks)))).join("");
  }

  /** A paragraph, heading or title; `list` is its place in a list. */
  private text(node: DocNode, list = "") {
    const { textAlign, lineHeight, indent, level } = (node.attrs ?? {}) as { textAlign?: string; lineHeight?: number; indent?: number; level?: number };
    const style = node.type === "title" ? "Title" : node.type === "heading" ? `Heading${level ?? 1}` : "";
    return paragraph(this.inline(node.content), [
      style && `<w:pStyle w:val="${style}"/>`, list, lineHeight && `<w:spacing w:line="${Math.round(lineHeight * 240)}" w:lineRule="auto"/>`,
      indent && !list && `<w:ind w:left="${indent * 720}"/>`, jc(textAlign),
    ].filter(Boolean).join(""));
  }

  private image({ attrs = {} }: DocNode) {
    const block = attrs as { file_id?: string; alt?: string; caption?: string; width_hint?: number; textAlign?: string };
    const align = jc(block.textAlign ?? "center");
    const picture = this.pictures.get(block.file_id ?? "");
    if (!picture) {
      this.note("có hình chưa tải được, chỉ ghi mô tả");
      return paragraph(textRun(`[Hình: ${block.alt || "chưa có mô tả"}]`, "<w:i/>"), align);
    }
    let at = this.media.indexOf(picture);
    if (at < 0) at = this.media.push(picture) - 1;
    const wide = Math.min((block.width_hint && block.width_hint < picture.width ? block.width_hint : picture.width) * EMU_PER_PIXEL, this.line * EMU_PER_TWIP);
    const [cx, cy] = [Math.round(wide), Math.round((wide * picture.height) / picture.width)];
    const id = ++this.ids;
    const drawing = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Hình ${id}" descr="${escapeXml(block.alt ?? "")}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Hình ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img${at}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    return paragraph(drawing, `${block.caption ? "<w:keepNext/>" : ""}${align}`) + (block.caption ? paragraph(textRun(block.caption, "<w:i/>"), jc("center")) : "");
  }

  private table(node: DocNode) {
    const rows = node.content ?? [];
    const columns = Math.max(1, ...rows.map((r) => r.content?.length ?? 0));
    const width = Math.floor(this.line / columns);
    const edge = ["top", "left", "bottom", "right", "insideH", "insideV"].map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join("");
    const bold = (n: DocNode): DocNode => (n.type === "text" ? { ...n, marks: [{ type: "bold" }, ...(n.marks ?? []).filter((m) => m.type !== "bold")] } : { ...n, content: n.content?.map(bold) });
    const body = rows.map((row, r) => {
      const header = r === 0 && !!row.content?.length && row.content.every((c) => c.type === "tableHeader");
      const cells = Array.from({ length: columns }, (_, c) => {
        const cell = row.content?.[c];
        const inner = (cell?.content ?? [{ type: "paragraph" }]).map((p) => this.text(cell?.type === "tableHeader" ? bold(p) : p)).join("");
        return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
      });
      return `<w:tr><w:trPr><w:cantSplit/>${header ? "<w:tblHeader/>" : ""}</w:trPr>${cells.join("")}</w:tr>`;
    });
    return `<w:tbl><w:tblPr><w:tblW w:w="${width * columns}" w:type="dxa"/><w:tblBorders>${edge}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(columns)}</w:tblGrid>${body.join("")}</w:tbl>`;
  }

  private list(node: DocNode, depth: number): string {
    const level = Math.min(depth, LEVELS - 1);
    const number = node.type === "orderedList" ? 9 + this.lists.push({ level, start: Number(node.attrs?.start ?? 1) }) : 1;
    const place = `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${number}"/></w:numPr>`;
    return (node.content ?? []).flatMap((item) => item.content ?? []).map((kid) => (kid.type === "paragraph" ? this.text(kid, place) : this.list(kid, depth + 1))).join("");
  }

  body(doc: DocNode) {
    const nodes = doc.content ?? [];
    return nodes.map((node, i) => {
      switch (node.type) {
        case "paragraph": case "heading": case "title": return this.text(node);
        case "mathBlock": return paragraph(this.math(String(node.attrs?.latex ?? ""), true));
        case "picture": return this.image(node);
        case "bulletList": case "orderedList": return this.list(node, 0);
        // Word joins two tables that touch, and wants a paragraph after the last.
        case "table": return this.table(node) + (nodes[i + 1] && nodes[i + 1].type !== "table" ? "" : paragraph(""));
        case "pageBreak": return paragraph('<w:r><w:br w:type="page"/></w:r>');
        case "horizontalRule": return paragraph("", '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="808080"/></w:pBdr>');
        default:
          this.note(`bỏ qua một phần nội dung không rõ loại (${node.type})`);
          return "";
      }
    }).join("");
  }

  parts(body: string): [string, string | Uint8Array][] {
    const { width, height, margins } = this.paper;
    const section = `<w:sectPr><w:pgSz w:w="${twips(width)}" w:h="${twips(height)}"${width > height ? ' w:orient="landscape"' : ""}/><w:pgMar w:top="${twips(margins.top)}" w:right="${twips(margins.right)}" w:bottom="${twips(margins.bottom)}" w:left="${twips(margins.left)}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;
    const levels = (format: string, text: (n: number) => string) => Array.from({ length: LEVELS }, (_, n) => `<w:lvl w:ilvl="${n}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text(n)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${567 * (n + 1)}" w:hanging="283"/></w:pPr></w:lvl>`).join("");
    const style = (id: string, name: string, props: string, run: string) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${props}</w:pPr><w:rPr>${run}</w:rPr></w:style>`;
    const heading = (n: 1 | 2 | 3) => style(`Heading${n}`, `heading ${n}`, `<w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="${n - 1}"/>`, `<w:b/>${n === 3 ? "<w:i/>" : ""}${size(SIZES[n])}`);
    const relation = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
    const file = (p: Picture, i: number) => `media/image${i}.${p.type}`;
    return [
      ["[Content_Types].xml", `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${[["document", "document.main"], ["styles", "styles"], ["numbering", "numbering"], ["settings", "settings"]].map(([name, kind]) => `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`).join("")}</Types>`],
      ["_rels/.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relation("r1", "officeDocument", "word/document.xml")}</Relationships>`],
      ["word/_rels/document.xml.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relation("r1", "styles", "styles.xml")}${relation("r2", "numbering", "numbering.xml")}${relation("r3", "settings", "settings.xml")}${this.media.map((p, i) => relation(`img${i}`, "image", file(p, i))).join("")}</Relationships>`],
      ["word/document.xml", `${HEAD}<w:document ${NS}><w:body>${body}${section}</w:body></w:document>`],
      ["word/styles.xml", `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${fonts(DEFAULT_FONT)}${size(SIZES.text)}<w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="80" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${style("Title", "Title", '<w:spacing w:before="0" w:after="120"/>', `<w:b/>${size(SIZES.title)}`)}${heading(1)}${heading(2)}${heading(3)}</w:styles>`],
      ["word/numbering.xml", `${HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${levels("bullet", (n) => "•◦▪"[n % 3])}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${levels("decimal", (n) => `%${n + 1}.`)}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${this.lists.map(({ level, start }, i) => `<w:num w:numId="${10 + i}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="${level}"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`).join("")}</w:numbering>`],
      ["word/settings.xml", `${HEAD}<w:settings ${NS}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><m:mathPr><m:mathFont m:val="Cambria Math"/><m:defJc m:val="centerGroup"/></m:mathPr></w:settings>`],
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

export async function toDocx(doc: DocNode, pictures = new Map<string, Picture>(), paper: Paper = PAPER): Promise<DocxResult> {
  const document = new Document(pictures, paper);
  const body = document.body(doc);
  return { bytes: await zip(document.parts(body)), notes: document.notes };
}
