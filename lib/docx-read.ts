// A Word file as lines of text, formulas, pictures and tables: the way back of docx.ts. Everything happens in the
// browser. Plain functions: node:test loads them.
import type { Block, Mark, Segment } from "./blocks.ts";
import { equationObject, oleStream, symbolLetter } from "./mtef.ts";
import { els, emptyReport, isEl, MATHTYPE_MARK, parse, readFormula, type El, type PasteReport } from "./office-math.ts";
import { mathPieces } from "./paste-math.ts";

/** A picture as it stands in the file; `crop` are the parts cut off at each side, from 0 to 1. */
export type WordPicture = { part: string; alt?: string; width?: number; crop?: { left: number; top: number; right: number; bottom: number } };
/** `hot`: underlined, coloured or highlighted, which is how teachers mark the right answer. */
export type Run = ((Segment & { block?: true }) | ({ t: "image" } & WordPicture)) & { hot?: true };
export type WordLine =
  | { kind: "text"; runs: Run[]; align?: "center" | "right"; /** What automatic numbering writes in front. */ label?: string; bullet?: true }
  | { kind: "table"; rows: WordLine[][][] };
export type WordFile = { lines: WordLine[]; media: Map<string, Uint8Array>; report: WordReport };
/** What did not come over whole. Nothing is lost in silence. */
export type WordReport = PasteReport & { equations: number; drawings: number; fields: number; notes: number; oldFonts: boolean };

export class UnreadableFile extends Error {}

const MAX_FILE = 50 * 1024 * 1024;
/** All parts unpacked: far above a real test, far below what would exhaust the browser. */
const MAX_UNPACKED = 200 * 1024 * 1024;

/** The parts of a zip archive that `wanted` names. */
export async function unzip(file: Uint8Array, wanted: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const broken = () => new UnreadableFile("Tệp bị hỏng hoặc không phải tệp Word (.docx).");
  // The directory at the end is found by its mark, past a comment of up to 64 KB.
  let end = file.length - 22;
  while (end >= 0 && end > file.length - 66_000 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) throw broken();
  const out = new Map<string, Uint8Array>();
  let left = MAX_UNPACKED;
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (at + 46 > file.length || view.getUint32(at, true) !== 0x02014b50) throw broken();
    const [flags, method, packed] = [view.getUint16(at + 8, true), view.getUint16(at + 10, true), view.getUint32(at + 20, true)];
    const [name, extra, comment, local] = [view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)];
    const title = new TextDecoder().decode(file.subarray(at + 46, at + 46 + name));
    at += 46 + name + extra + comment;
    if (!wanted(title)) continue;
    if (flags & 1) throw new UnreadableFile("Tệp có mật khẩu. Hãy bỏ mật khẩu trong Word rồi thử lại.");
    if (local + 30 > file.length || view.getUint32(local, true) !== 0x04034b50 || (method !== 0 && method !== 8)) throw broken();
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = file.subarray(start, start + packed);
    if (method === 0) {
      left -= data.length;
      out.set(title, data);
    } else {
      const chunks: Uint8Array[] = [];
      const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      try {
        for (let got = await reader.read(); !got.done; got = await reader.read()) {
          left -= got.value.length;
          // Counted while unpacking: the sizes written in the file cannot be trusted.
          if (left < 0) break;
          chunks.push(got.value);
        }
      } catch {
        throw broken();
      }
      if (left < 0) void reader.cancel().catch(() => {});
      out.set(title, new Uint8Array(await new Blob(chunks as BlobPart[]).arrayBuffer()));
    }
    if (left < 0) throw new UnreadableFile("Tệp quá lớn sau khi giải nén nên không mở được.");
  }
  return out;
}

const child = (el: El | undefined, tag: string) => el && els(el).find((k) => k.tag === tag);
const val = (el: El | undefined, tag: string) => child(el, tag)?.attrs["w:val"];
/** A switch such as <w:b/>: there and not turned off. */
const on = (el: El | undefined, tag: string) => {
  const found = child(el, tag);
  return !!found && !/^(0|false|off|none)$/.test(found.attrs["w:val"] ?? "1");
};
const find = (el: El, tag: string): El | undefined => {
  for (const kid of els(el)) {
    const found = kid.tag === tag ? kid : find(kid, tag);
    if (found) return found;
  }
  return undefined;
};
const ORDER: Mark[] = ["bold", "italic", "underline", "sub", "sup"];

/** Written colours that are only black or grey say nothing. */
function coloured(properties: El | undefined) {
  const color = val(properties, "w:color") ?? "";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(color.slice(i, i + 2), 16));
  const vivid = /^[0-9a-f]{6}$/i.test(color) && Math.max(r, g, b) - Math.min(r, g, b) > 90;
  return vivid || !["none", undefined].includes(val(properties, "w:highlight"));
}

type Level = { format: string; text: string; start: number };
/** The numbers Word writes by itself: "Câu 1.", "A.", "•". */
class Numbering {
  private levels = new Map<string, Level[]>();
  private counts = new Map<string, number[]>();
  private abstractOf = new Map<string, string>();

  private styles: Map<string, El>;

  constructor(xml: string | undefined, styles: Map<string, El>) {
    this.styles = styles;
    const root = xml ? find(parse(xml), "w:numbering") : undefined;
    if (!root) return;
    const read = (level: El): Level => ({ format: val(level, "w:numFmt") ?? "decimal", text: val(level, "w:lvlText") ?? "", start: Number(val(level, "w:start") ?? 1) });
    const abstract = new Map<string, Level[]>();
    for (const item of els(root).filter((k) => k.tag === "w:abstractNum")) {
      const list: Level[] = [];
      els(item).filter((k) => k.tag === "w:lvl").forEach((l) => (list[Number(l.attrs["w:ilvl"])] = read(l)));
      abstract.set(item.attrs["w:abstractNumId"], list);
    }
    for (const item of els(root).filter((k) => k.tag === "w:num")) {
      const id = item.attrs["w:numId"];
      const list = [...(abstract.get(val(item, "w:abstractNumId") ?? "") ?? [])];
      let own = false;
      for (const change of els(item).filter((k) => k.tag === "w:lvlOverride")) {
        const level = Number(change.attrs["w:ilvl"]);
        const whole = child(change, "w:lvl");
        const start = val(change, "w:startOverride");
        if (whole) list[level] = read(whole);
        if (start && list[level]) list[level] = { ...list[level], start: Number(start) };
        own ||= !!start;
      }
      this.levels.set(id, list);
      // Lists made from one pattern count on together, unless told to start again.
      this.abstractOf.set(id, own ? `own ${id}` : (val(item, "w:abstractNumId") ?? id));
    }
  }

  private static write(n: number, format: string) {
    if (/Letter$/.test(format)) {
      const letter = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1);
      return format === "upperLetter" ? letter.toUpperCase() : letter;
    }
    if (/Roman$/.test(format)) {
      let out = "";
      for (const [value, sign] of [[100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]] as const) for (; n >= value; n -= value) out += sign;
      return format === "upperRoman" ? out.toUpperCase() : out;
    }
    return format === "none" ? "" : String(n);
  }

  /** The number of a paragraph, of its own or of its style. */
  label(properties: El | undefined): { label?: string; bullet?: true } {
    let numbering = child(properties, "w:numPr");
    const seen = new Set<string>();
    for (let style = val(properties, "w:pStyle"); !numbering && style && !seen.has(style); style = val(this.styles.get(style), "w:basedOn")) {
      seen.add(style);
      numbering = child(child(this.styles.get(style), "w:pPr"), "w:numPr");
    }
    const id = val(numbering, "w:numId");
    const at = Number(val(numbering, "w:ilvl") ?? 0);
    const levels = id ? this.levels.get(id) : undefined;
    const level = levels?.[at];
    if (!id || !levels || !level) return {};
    if (level.format === "bullet") return { bullet: true };
    const key = this.abstractOf.get(id)!;
    const counts = this.counts.get(key) ?? [];
    this.counts.set(key, counts);
    counts[at] = (counts[at] ?? level.start - 1) + 1;
    counts.length = at + 1;
    const label = level.text.replace(/%(\d)/g, (_, n) => {
      const other = levels[Number(n) - 1];
      return other ? Numbering.write(counts[Number(n) - 1] ?? other.start, other.format) : "";
    });
    return label ? { label } : {};
  }
}

class Reader {
  report: WordReport = { ...emptyReport(), equations: 0, drawings: 0, fields: 0, notes: 0, oldFonts: false };
  used = new Set<string>();
  private xml: string;
  private links: Map<string, string>;
  private parts: Map<string, Uint8Array>;
  private numbering: Numbering;
  /** Paragraphs of text boxes, put after the paragraph they hang on. */
  private boxes: WordLine[] = [];

  constructor(xml: string, links: Map<string, string>, parts: Map<string, Uint8Array>, numbering: Numbering) {
    this.xml = xml;
    this.links = links;
    this.parts = parts;
    this.numbering = numbering;
  }

  lines(el: El, depth = 0): WordLine[] {
    return els(el).flatMap((kid): WordLine[] => {
      if (kid.tag === "w:p") {
        const line = this.paragraph(kid);
        return [line, ...this.boxes.splice(0)];
      }
      if (kid.tag === "w:tbl" && depth < 5) return [{ kind: "table", rows: this.rows(kid, depth + 1) }];
      if (["w:sdt", "w:sdtContent", "w:customXml", "w:ins", "w:moveTo", "w:smartTag"].includes(kid.tag)) return this.lines(kid, depth);
      // A formula or a table deeper than looked at must not vanish.
      if (kid.tag === "m:oMathPara" || kid.tag === "m:oMath") return [{ kind: "text", runs: this.runs({ ...kid, kids: [kid] }) }];
      return kid.tag === "w:tbl" ? this.rows(kid, 0).flat(2) : [];
    });
  }

  private rows(table: El, depth: number): WordLine[][][] {
    const all = (el: El, tag: string): El[] => els(el).flatMap((k) => (k.tag === tag ? [k] : ["w:sdt", "w:sdtContent", "w:customXml", "w:ins"].includes(k.tag) ? all(k, tag) : []));
    return all(table, "w:tr").map((row) => all(row, "w:tc").flatMap((cell) => {
      const span = Math.min(Math.max(Number(val(child(cell, "w:tcPr"), "w:gridSpan") ?? 1), 1), 20);
      // The format has no merged cells: a wide one is followed by empty ones.
      return [this.lines(cell, depth), ...Array.from({ length: span - 1 }, () => [])];
    }));
  }

  private paragraph(p: El): WordLine {
    const properties = child(p, "w:pPr");
    const jc = val(properties, "w:jc");
    return { kind: "text", runs: tidy(this.runs(p)), ...(jc === "center" ? { align: "center" as const } : jc === "right" || jc === "end" ? { align: "right" as const } : {}), ...this.numbering.label(properties) };
  }

  private formula(markup: string, block: boolean): Run[] {
    const read = readFormula(markup, block, this.report);
    return "latex" in read ? [{ t: "math", latex: read.latex, ...(block ? { block: true as const } : {}) }] : read.text ? [{ t: "text", v: read.text }] : [];
  }

  private runs(el: El): Run[] {
    const out: Run[] = [];
    // Between "begin" and "separate" stands the code of a field, not its text.
    let field = 0;
    let code = "";
    const walk = (from: El) => {
      for (const kid of els(from)) {
        switch (kid.tag) {
          case "w:r":
            if (kid.kids.length) this.run(kid, out, {
              mark: (type) => {
                if (type === "begin") field++;
                else if (field) {
                  if (type === "separate" || type === "end") field--;
                  if (/^\s*EQ\s/i.test(code)) {
                    // Word's oldest formulas are fields: their code is kept, it can still be read.
                    this.report.fields++;
                    out.push({ t: "text", v: `[${code.trim()}]` });
                  }
                  code = "";
                }
              },
              code: (text) => (code += text), hidden: () => field > 0,
            });
            break;
          case "m:oMathPara":
            els(kid).filter((k) => k.tag === "m:oMath").forEach((k) => out.push(...this.formula(this.source(k), true)));
            break;
          case "m:oMath":
            out.push(...this.formula(this.source(kid), false));
            break;
          case "w:pPr": case "w:del": case "w:moveFrom":
            break;
          default:
            walk(kid);
        }
      }
    };
    walk(el);
    return out;
  }

  /** The markup of a formula, without what was struck out while changes were tracked. */
  private source(el: El) {
    return this.xml.slice(el.from, el.to).replace(/<w:(del|moveFrom)\s[\s\S]*?<\/w:\1>/g, "");
  }

  private run(run: El, out: Run[], field: { mark: (type?: string) => void; code: (text: string) => void; hidden: () => boolean }) {
    const properties = child(run, "w:rPr");
    if (on(properties, "w:vanish")) return;
    const fonts = child(properties, "w:rFonts")?.attrs ?? {};
    const font = fonts["w:ascii"] ?? fonts["w:hAnsi"] ?? "";
    const align = val(properties, "w:vertAlign");
    const has: Record<Mark, boolean> = { bold: on(properties, "w:b"), italic: on(properties, "w:i"), underline: on(properties, "w:u"), sub: align === "subscript", sup: align === "superscript" };
    const marks = ORDER.filter((m) => has[m]);
    const hot = has.underline || coloured(properties) ? { hot: true as const } : {};
    const write = (raw: string) => {
      const text = raw.replace(/[\u200b\u200c\ufeff\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/\u00ad/g, "");
      if (!text || field.hidden()) return;
      if (/^(\.Vn|VNI[- ])/i.test(font) && /[^\x00-\x7f]/.test(text)) this.report.oldFonts = true;
      const v = on(properties, "w:caps") ? text.toLocaleUpperCase("vi") : text;
      out.push({ ...(!marks.length ? { t: "text", v } : marks.join() === "bold" ? { t: "bold", v } : { t: "text", v, marks }), ...hot });
    };
    const inside = (el: El) => {
      for (const kid of els(el)) {
        switch (kid.tag) {
          case "w:t": {
            const text = kid.kids.filter((k) => !isEl(k)).join("");
            write(/^Symbol$/i.test(font) ? [...text].map((c) => (c >= "\uf000" && c <= "\uf0ff" ? symbolLetter(c.charCodeAt(0)) : c)).join("") : text);
            break;
          }
          case "w:sym": {
            const drawn = /^Symbol$/i.test(kid.attrs["w:font"] ?? "") ? symbolLetter(parseInt(kid.attrs["w:char"] ?? "", 16)) : "";
            if (!drawn) this.report.changed++;
            write(drawn || "□");
            break;
          }
          case "w:tab": case "w:ptab": write("\t"); break;
          case "w:br": case "w:cr": if (!/^(page|column)$/.test(kid.attrs["w:type"] ?? "")) write("\n"); break;
          case "w:noBreakHyphen": write("-"); break;
          case "w:fldChar": field.mark(kid.attrs["w:fldCharType"]); break;
          case "w:instrText": field.code(kid.kids.filter((k) => !isEl(k)).join("")); break;
          case "w:footnoteReference": case "w:endnoteReference": this.report.notes++; break;
          case "mc:AlternateContent": {
            // Two ways to draw one thing: the first, unless only the second is a picture.
            const [choice, fallback] = [child(kid, "mc:Choice"), child(kid, "mc:Fallback")];
            const best = choice && (find(choice, "pic:pic") || find(choice, "w:txbxContent") || !fallback || !find(fallback, "v:imagedata")) ? choice : (fallback ?? choice);
            if (best) inside(best);
            break;
          }
          case "w:object": out.push(...this.object(kid)); break;
          case "w:drawing": case "w:pict": out.push(...this.drawing(kid)); break;
          default:
        }
      }
    };
    inside(run);
  }

  /** An embedded object: a formula of MathType or of the old Equation Editor, else its picture. */
  private object(el: El): Run[] {
    const ole = find(el, "o:OLEObject");
    if (!/^Equation\./i.test(ole?.attrs.ProgID ?? "")) return this.drawing(el);
    const file = this.parts.get(this.links.get(ole!.attrs["r:id"] ?? "") ?? "");
    const found = file && equationObject(file);
    if (found) {
      const [failed, changed] = [this.report.failed, this.report.changed];
      const runs = this.formula(found.mathml, false);
      if (this.report.failed === failed) {
        this.report.equations++;
        if (found.doubtful && this.report.changed === changed) this.report.changed++;
        return runs;
      }
      this.report.failed = failed;
    }
    this.report.mathtype++;
    return [{ t: "text", v: MATHTYPE_MARK }];
  }

  private drawing(el: El): Run[] {
    const box = find(el, "w:txbxContent");
    if (box) this.boxes.push(...this.lines(box, 1));
    const blip = find(el, "a:blip");
    const old = find(el, "v:imagedata");
    const part = this.links.get(blip?.attrs["r:embed"] ?? blip?.attrs["r:link"] ?? old?.attrs["r:id"] ?? "");
    if (!part || !this.parts.has(part)) {
      if (box) return [];
      this.report.drawings++;
      return [{ t: "text", v: "[hình vẽ trong Word]" }];
    }
    this.used.add(part);
    const extent = find(el, "wp:extent");
    const points = /width:([\d.]+)pt/.exec(find(el, "v:shape")?.attrs.style ?? "")?.[1];
    const width = extent ? Number(extent.attrs.cx) / 9525 : points ? Number(points) / 0.75 : 0;
    const cut = find(el, "a:srcRect")?.attrs;
    const side = (name: string) => Math.min(Math.max(Number(cut?.[name] ?? 0) / 100_000, 0), 0.95);
    const crop = { left: side("l"), top: side("t"), right: side("r"), bottom: side("b") };
    const about = find(el, "wp:docPr")?.attrs.descr?.trim().slice(0, 500);
    return [{ t: "image", part, ...(about ? { alt: about } : {}), ...(width >= 1 ? { width: Math.min(Math.round(width), 4000) } : {}), ...(Object.values(crop).some(Boolean) && crop.left + crop.right < 1 && crop.top + crop.bottom < 1 ? { crop } : {}) }];
  }
}

const same = (a: Run, b: Run) => "v" in a && "v" in b && a.t === b.t && !!a.hot === !!b.hot && ("marks" in a ? a.marks?.join() : "") === ("marks" in b ? b.marks?.join() : "");

/** Neighbours in one style are one run, letters and their accents are one sign, and LaTeX between dollar signs is a formula. */
function tidy(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    const last = out.at(-1);
    if (last && "v" in last && "v" in run && same(last, run)) out[out.length - 1] = { ...last, v: last.v + run.v };
    else out.push(run);
  }
  return out.map((run) => ("v" in run ? { ...run, v: run.v.normalize("NFC") } : run)).flatMap((run): Run[] => {
    const pieces = "v" in run ? mathPieces(run.v) : null;
    return pieces ? pieces.filter((p) => p.value).map((p) => (p.math ? { t: "math", latex: p.value, ...(p.block ? { block: true as const } : {}) } : { ...run, v: p.value } as Run)) : [run];
  });
}

/** Where the relations of the document lead, as names of parts. */
function relations(xml: string | undefined) {
  const out = new Map<string, string>();
  if (xml) for (const el of els(find(parse(xml), "Relationships") ?? parse(""))) {
    if (el.attrs.TargetMode === "External" || !el.attrs.Target) continue;
    const path = el.attrs.Target.startsWith("/") ? el.attrs.Target.slice(1) : `word/${el.attrs.Target}`;
    const steps: string[] = [];
    for (const step of path.split("/")) if (step === "..") steps.pop(); else if (step !== ".") steps.push(step);
    out.set(el.attrs.Id, steps.join("/"));
  }
  return out;
}

export async function readDocx(file: Uint8Array): Promise<WordFile> {
  if (file.length > MAX_FILE) throw new UnreadableFile("Tệp lớn hơn 50 MB. Hãy chia thành nhiều tệp nhỏ.");
  if (file.length > 4 && file[0] === 0xd0 && file[1] === 0xcf)
    throw new UnreadableFile(oleStream(file, "EncryptedPackage")
      ? "Tệp có mật khẩu. Hãy bỏ mật khẩu trong Word rồi thử lại."
      : "Đây là tệp Word đời cũ (.doc). Hãy mở bằng Word, chọn Save As, lưu thành .docx rồi thử lại.");
  const parts = await unzip(file, (name) => /^word\/(document|numbering|styles)\.xml$|^word\/_rels\/document\.xml\.rels$|^word\/(media|embeddings)\//.test(name));
  const text = (name: string) => {
    const part = parts.get(name);
    return part && new TextDecoder(part[0] === 0xff && part[1] === 0xfe ? "utf-16le" : "utf-8").decode(part);
  };
  const xml = text("word/document.xml");
  const body = xml && find(parse(xml), "w:body");
  if (!xml || !body) throw new UnreadableFile("Tệp bị hỏng hoặc không phải tệp Word (.docx).");
  const styles = text("word/styles.xml");
  const named = new Map(styles ? els(find(parse(styles), "w:styles") ?? body).filter((k) => k.tag === "w:style").map((k) => [k.attrs["w:styleId"], k]) : []);
  const reader = new Reader(xml, relations(text("word/_rels/document.xml.rels")), parts, new Numbering(text("word/numbering.xml"), named));
  const lines = reader.lines(body);
  return { lines, media: new Map([...reader.used].map((name) => [name, parts.get(name)!])), report: reader.report };
}

/** A picture block still to be uploaded: its file_id starts with this, followed by a number. */
export const PENDING = "word-picture-";

/** Lines as the blocks of a question. `pictures` collects what has to be uploaded; places in it are the file_ids. */
export function toBlocks(lines: WordLine[], pictures: WordPicture[]): Block[] {
  const out: Block[] = [];
  /** Text of a list item or a cell, on one line of segments. */
  const segments = (runs: Run[]): Segment[] => {
    const clean = runs.flatMap((run): Segment[] => {
      if (run.t === "image") return [];
      if (run.t === "math") return [{ t: "math", latex: run.latex }];
      // The API takes 5000 characters in one piece.
      return (run.v.match(/[\s\S]{1,5000}/g) ?? []).map((v): Segment => (run.t === "bold" ? { t: "bold", v } : { t: "text", v, ...(run.marks ? { marks: run.marks } : {}) }));
    });
    const merged: Segment[] = [];
    for (const s of clean) {
      const last = merged.at(-1);
      if (last && last.t !== "math" && s.t !== "math" && same(last, s) && last.v.length + s.v.length <= 5000) merged[merged.length - 1] = { ...last, v: last.v + s.v };
      else merged.push(s);
    }
    const trim = (at: number, how: "trimStart" | "trimEnd") => {
      for (let s = merged.at(at); s && s.t !== "math"; s = merged.at(at)) {
        const v = s.v[how]();
        if (v) return void (merged[at < 0 ? merged.length + at : at] = { ...s, v });
        merged.splice(at, 1);
      }
    };
    trim(0, "trimStart");
    trim(-1, "trimEnd");
    return merged;
  };
  const image = ({ part, alt, width, crop }: WordPicture) => {
    const at = pictures.push({ part, ...(crop ? { crop } : {}) }) - 1;
    out.push({ type: "image", file_id: PENDING + at, alt: alt ?? "", ...(width ? { width_hint: width } : {}) });
  };
  /** One text block per 200 segments, as the API takes them. */
  const text = (list: Segment[], align?: "center" | "right") => {
    for (let i = 0; i < list.length; i += 200) out.push({ type: "text", segments: list.slice(i, i + 200), ...(align ? { align } : {}) });
  };

  for (const line of lines) {
    if (line.kind === "table") {
      const cells = line.rows.map((row) => row.map((cell) => {
        const runs = cell.flatMap((l, i): Run[] => (l.kind === "text" ? [...(i ? [{ t: "text" as const, v: "\n" }] : []), ...(l.label ? [{ t: "text" as const, v: `${l.label} ` }] : []), ...l.runs]
          // A table in a cell: its words stay, its lines cannot.
          : l.rows.flatMap((r) => [{ t: "text" as const, v: "\n" }, ...r.flatMap((c) => c.flatMap((x) => (x.kind === "text" ? [...x.runs, { t: "text" as const, v: "  " }] : [])))])));
        return runs;
      })).filter((row) => row.length);
      const width = Math.min(Math.max(0, ...cells.map((r) => r.length)), 20);
      if (!width) continue;
      for (let i = 0; i < cells.length; i += 50) out.push({ type: "table", rows: cells.slice(i, i + 50).map((row) => Array.from({ length: width }, (_, c) => segments(row[c] ?? []).slice(0, 200))) });
      // A cell holds only text: its pictures follow the table.
      cells.flat(2).forEach((run) => run.t === "image" && image(run));
      continue;
    }
    const inline = line.runs.filter((r) => r.t !== "image");
    // Centred words in italics right under a picture are its caption: docx.ts writes them so.
    const above = out.at(-1);
    if (above?.type === "image" && !above.caption && line.align === "center" && inline.length && inline.length === line.runs.length && inline.every((r) => r.t === "text" && r.marks?.join() === "italic")) {
      above.caption = inline.map((r) => (r.t === "text" ? r.v : "")).join("").trim().slice(0, 500);
      continue;
    }
    if (line.bullet || /^\d+[.)]$/.test(line.label ?? "")) {
      const item = segments(inline);
      const last = out.at(-1);
      const ordered = !line.bullet;
      const number = ordered ? parseInt(line.label!) : 0;
      if (item.length) {
        // Our lists always start from 1: a number that would change is written as text.
        if (last?.type === "list" && last.ordered === ordered && last.items.length < 50 && (!ordered || last.items.length === number - 1)) last.items.push(item);
        else if (!ordered || number === 1) out.push({ type: "list", ordered, items: [item] });
        else text([{ t: "text", v: `${line.label} ` }, ...item]);
      }
    } else {
      let part: Run[] = line.label ? [{ t: "text", v: `${line.label} ` }] : [];
      for (const run of inline) {
        if (run.t === "math" && run.block) {
          text(segments(part), line.align);
          part = [];
          out.push({ type: "math_block", latex: run.latex });
        } else part.push(run);
      }
      text(segments(part), line.align);
    }
    line.runs.forEach((run) => run.t === "image" && image(run));
  }
  return out;
}

/** What the teacher should know about the file as a whole. */
export function wordNotes(report: WordReport): string[] {
  const { failed, changed, mathtype, drawings, fields, notes, oldFonts } = report;
  return [
    mathtype && `${mathtype} công thức MathType không đọc được. Chỗ đó đang ghi "${MATHTYPE_MARK}".`,
    failed && `${failed} công thức chưa đọc được nên được giữ ở dạng chữ. Hãy gõ lại bằng nút Công thức.`,
    changed && `${changed} công thức hoặc ký hiệu có thể khác bản gốc. Hãy so lại với tài liệu của bạn.`,
    fields && `${fields} công thức kiểu cũ của Word (trường EQ) được giữ ở dạng mã trong ngoặc vuông. Hãy gõ lại bằng nút Công thức.`,
    drawings && `${drawings} hình vẽ bằng công cụ của Word chưa nhập được. Chỗ đó đang ghi "[hình vẽ trong Word]". Hãy chụp hình đó rồi chèn lại.`,
    notes && `${notes} chú thích cuối trang không được nhập.`,
    oldFonts && "Tệp dùng phông chữ cũ (.VnTime hoặc VNI) nên chữ có dấu bị sai. Hãy chuyển tệp sang Unicode (ví dụ bằng Unikey) rồi nhập lại.",
  ].filter((n): n is string => !!n);
}
