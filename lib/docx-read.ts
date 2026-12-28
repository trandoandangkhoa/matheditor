// A Word file as lines of text, formulas, pictures and tables: the way back of docx.ts. Everything happens in the
// browser. Plain functions: node:test loads them.
import { DEFAULT_FONT, SIZES, type DocNode, type Look, type Paper } from "./doc-nodes.ts";
import { fontName } from "./doc-schema.ts";
import { equationObject, oleStream, symbolLetter } from "./mtef.ts";
import { els, emptyReport, isEl, MATHTYPE_MARK, parse, readFormula, type El, type PasteReport } from "./office-math.ts";
import { mathPieces } from "./paste-math.ts";

/** A picture as it stands in the file; `crop` are the parts cut off at each side, from 0 to 1. */
export type WordPicture = { part: string; alt?: string; width?: number; crop?: { left: number; top: number; right: number; bottom: number } };
/** Marks by the names the editor has for them, in its order. */
type Mark = "bold" | "italic" | "strike" | "underline" | "subscript" | "superscript";
export type Run =
  | { t: "text"; v: string; marks?: Mark[]; look?: Look }
  | { t: "math"; latex: string; block?: true }
  | ({ t: "image" } & WordPicture)
  /** A new page starts here. */
  | { t: "break" };
export type WordLine =
  | {
    kind: "text"; runs: Run[]; align?: "center" | "right" | "justify"; style?: "title" | 1 | 2 | 3; line?: number; indent?: number;
    /** What automatic numbering writes in front, and how deep it stands. */
    label?: string; bullet?: true; level?: number;
    /** Nothing but a line under it. */
    rule?: true;
  }
  | { kind: "table"; rows: WordLine[][][] };
export type WordFile = { lines: WordLine[]; media: Map<string, Uint8Array>; report: WordReport; paper?: Paper };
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
const ORDER: Mark[] = ["bold", "italic", "strike", "underline", "subscript", "superscript"];

/** The pens of Word by name. */
const HIGHLIGHT: Record<string, string> = {
  yellow: "#ffff00", green: "#00ff00", cyan: "#00ffff", magenta: "#ff00ff", blue: "#0000ff", red: "#ff0000", darkBlue: "#000080", darkCyan: "#008080",
  darkGreen: "#008000", darkMagenta: "#800080", darkRed: "#800000", darkYellow: "#808000", darkGray: "#808080", lightGray: "#c0c0c0", black: "#000000",
};
/** Colour, size and font as written on a run; `plain` is what the whole file has, which need not be written on it. */
function lookOf(properties: El | undefined, plain: Look = {}): Look | undefined {
  const color = (value: string | undefined, none: string) => (value && /^[0-9a-f]{6}$/i.test(value) && value.toLowerCase() !== none ? `#${value.toLowerCase()}` : undefined);
  const points = Number(val(properties, "w:sz")) / 2;
  const fonts = child(properties, "w:rFonts")?.attrs ?? {};
  const look: Look = {
    color: color(val(properties, "w:color"), "000000"),
    background: HIGHLIGHT[val(properties, "w:highlight") ?? ""] ?? color(child(properties, "w:shd")?.attrs["w:fill"], "ffffff"),
    size: points >= 1 && points <= 400 ? points : plain.size,
    font: fontName(fonts["w:ascii"] ?? fonts["w:hAnsi"] ?? "") ?? plain.font,
  };
  const said = Object.entries(look).filter(([, v]) => v);
  return said.length ? Object.fromEntries(said) : undefined;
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
  label(properties: El | undefined): { label?: string; bullet?: true; level?: number } {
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
    if (level.format === "bullet") return { bullet: true, ...(at ? { level: at } : {}) };
    const key = this.abstractOf.get(id)!;
    const counts = this.counts.get(key) ?? [];
    this.counts.set(key, counts);
    counts[at] = (counts[at] ?? level.start - 1) + 1;
    counts.length = at + 1;
    const label = level.text.replace(/%(\d)/g, (_, n) => {
      const other = levels[Number(n) - 1];
      return other ? Numbering.write(counts[Number(n) - 1] ?? other.start, other.format) : "";
    });
    return label ? { label, ...(at ? { level: at } : {}) } : {};
  }
}

class Reader {
  report: WordReport = { ...emptyReport(), equations: 0, drawings: 0, fields: 0, notes: 0, oldFonts: false };
  used = new Set<string>();
  private xml: string;
  private links: Map<string, string>;
  private parts: Map<string, Uint8Array>;
  private numbering: Numbering;
  private styles: Map<string, El>;
  /** How text looks where nothing is written on it. */
  private plain: Look;
  /** Paragraphs of text boxes, put after the paragraph they hang on. */
  private boxes: WordLine[] = [];

  constructor(xml: string, links: Map<string, string>, parts: Map<string, Uint8Array>, numbering: Numbering, styles: Map<string, El>, plain: Look) {
    this.xml = xml;
    this.links = links;
    this.parts = parts;
    this.numbering = numbering;
    this.styles = styles;
    this.plain = plain;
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
    const jc = val(properties, "w:jc") ?? "";
    const align = ({ center: "center", right: "right", end: "right", both: "justify" } as const)[jc];
    const id = val(properties, "w:pStyle") ?? "";
    const named = (val(this.styles.get(id), "w:name") ?? id).toLowerCase();
    const heading = /^heading ?([1-9])$/.exec(named)?.[1];
    const style = named === "title" ? "title" : heading ? (Math.min(Number(heading), 3) as 1 | 2 | 3) : undefined;
    const spacing = child(properties, "w:spacing")?.attrs ?? {};
    const line = (spacing["w:lineRule"] ?? "auto") === "auto" ? Math.round((Number(spacing["w:line"] ?? 0) / 240) * 100) / 100 : 0;
    const numbered = this.numbering.label(properties);
    const side = child(properties, "w:ind")?.attrs ?? {};
    const indent = numbered.label || numbered.bullet ? 0 : Math.min(Math.max(Math.round(Number(side["w:left"] ?? side["w:start"] ?? 0) / 720), 0), 8);
    // A heading has its own size: that of the file is for running text.
    const runs = tidy(this.runs(p, style ? {} : this.plain));
    return {
      kind: "text", runs, ...(align ? { align } : {}), ...(style ? { style } : {}), ...(line >= 0.5 && line <= 5 ? { line } : {}), ...(indent ? { indent } : {}), ...numbered,
      ...(!runs.length && child(child(properties, "w:pBdr"), "w:bottom") ? { rule: true as const } : {}),
    };
  }

  private formula(markup: string, block: boolean): Run[] {
    const read = readFormula(markup, block, this.report);
    return "latex" in read ? [{ t: "math", latex: read.latex, ...(block ? { block: true as const } : {}) }] : read.text ? [{ t: "text", v: read.text }] : [];
  }

  private runs(el: El, plain: Look = {}): Run[] {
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
            }, plain);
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

  private run(run: El, out: Run[], field: { mark: (type?: string) => void; code: (text: string) => void; hidden: () => boolean }, plain: Look) {
    const properties = child(run, "w:rPr");
    if (on(properties, "w:vanish")) return;
    const fonts = child(properties, "w:rFonts")?.attrs ?? {};
    const font = fonts["w:ascii"] ?? fonts["w:hAnsi"] ?? "";
    const align = val(properties, "w:vertAlign");
    const has: Record<Mark, boolean> = { bold: on(properties, "w:b"), italic: on(properties, "w:i"), strike: on(properties, "w:strike"), underline: on(properties, "w:u"), subscript: align === "subscript", superscript: align === "superscript" };
    const marks = ORDER.filter((m) => has[m]);
    const look = lookOf(properties, plain);
    const write = (raw: string) => {
      const text = raw.replace(/[\u200b\u200c\ufeff\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/\u00ad/g, "");
      if (!text || field.hidden()) return;
      if (/^(\.Vn|VNI[- ])/i.test(font) && /[^\x00-\x7f]/.test(text)) this.report.oldFonts = true;
      const v = on(properties, "w:caps") ? text.toLocaleUpperCase("vi") : text;
      out.push({ t: "text", v, ...(marks.length ? { marks } : {}), ...(look ? { look } : {}) });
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
          case "w:br": case "w:cr": 
            if (kid.attrs["w:type"] === "page") out.push({ t: "break" });
            else if (kid.attrs["w:type"] !== "column") write("\n");
            break;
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

const same = (a: Run, b: Run) => a.t === "text" && b.t === "text" && a.marks?.join() === b.marks?.join() && JSON.stringify(a.look) === JSON.stringify(b.look);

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

/** The paper of the last section, which most files have only one of. */
function paperOf(body: El): { paper?: Paper } {
  const section = child(body, "w:sectPr");
  const [page, edge] = [child(section, "w:pgSz")?.attrs, child(section, "w:pgMar")?.attrs];
  const mm = (value: string | undefined, least: number, most: number, otherwise: number) => {
    const found = Math.round((Math.abs(Number(value)) / 1440) * 25.4);
    return value !== undefined && found >= least && found <= most ? found : otherwise;
  };
  if (!page) return {};
  const [width, height] = [mm(page["w:w"], 80, 600, 210), mm(page["w:h"], 80, 600, 297)];
  // The margins never leave less than a third of the paper for the text.
  const side = (name: string, whole: number) => mm(edge?.[`w:${name}`], 0, Math.floor(whole / 3), 20);
  return { paper: { width, height, margins: { top: side("top", height), right: side("right", width), bottom: side("bottom", height), left: side("left", width) } } };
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
  const sheet = styles ? find(parse(styles), "w:docDefaults") : undefined;
  const normal = [...named.values()].find((k) => k.attrs["w:type"] === "paragraph" && /^(1|true|on)$/.test(k.attrs["w:default"] ?? ""));
  const plain = lookOf(child(normal, "w:rPr"), lookOf(sheet && find(sheet, "w:rPr"))) ?? {};
  // What the page has anyway is not written on every run.
  const base: Look = { ...(plain.size && plain.size !== SIZES.text ? { size: plain.size } : {}), ...(plain.font && plain.font !== DEFAULT_FONT ? { font: plain.font } : {}) };
  const reader = new Reader(xml, relations(text("word/_rels/document.xml.rels")), parts, new Numbering(text("word/numbering.xml"), named), named, base);
  const lines = reader.lines(body);
  return { ...paperOf(body), lines, media: new Map([...reader.used].map((name) => [name, parts.get(name)!])), report: reader.report };
}

/** A picture still to be stored: its file_id starts with this, followed by its place in `pictures`. */
export const PENDING = "word-picture-";

/** Lines as the content of a document. */
export function toNodes(lines: WordLine[]): { content: DocNode[]; pictures: WordPicture[] } {
  const out: DocNode[] = [];
  const pictures: WordPicture[] = [];
  /** The lists still going on, the outermost first. */
  let open: DocNode[] = [];

  const inline = (runs: Run[]): DocNode[] => runs.flatMap((run): DocNode[] => {
    if (run.t === "math") return [{ type: "mathInline", attrs: { latex: run.latex } }];
    if (run.t !== "text") return [];
    const names = [...(run.look ? [{ type: "textStyle", attrs: { ...run.look } }] : []), ...(run.marks ?? []).map((type) => ({ type }))];
    const marks = names.length ? { marks: names } : {};
    return run.v.split("\n").flatMap((text, i) => [...(i ? [{ type: "hardBreak", ...marks }] : []), ...(text ? [{ type: "text", text, ...marks }] : [])]);
  });
  const block = (type: string, content: DocNode[], attrs: Record<string, unknown> = {}): DocNode => {
    const said = Object.entries(attrs).filter(([, v]) => v);
    return { type, ...(said.length ? { attrs: Object.fromEntries(said) } : {}), ...(content.length ? { content } : {}) };
  };
  const image = ({ part, alt, width, crop }: WordPicture, align?: string) => {
    const at = pictures.push({ part, ...(crop ? { crop } : {}) }) - 1;
    out.push({ type: "picture", attrs: { file_id: PENDING + at, alt: alt ?? "", ...(width ? { width_hint: width } : {}), ...(align === "center" ? {} : { textAlign: align === "right" ? "right" : "left" }) } });
  };
  const named = (line: WordLine & { kind: "text" }): Run[] => (line.label ? [{ t: "text", v: `${line.label} ` }, ...line.runs] : line.bullet ? [{ t: "text", v: "• " }, ...line.runs] : line.runs);

  /** Puts a line into the list it goes on with, or starts one. */
  const listed = (line: WordLine & { kind: "text" }, content: DocNode[]) => {
    const number = line.bullet ? 0 : parseInt(line.label!);
    const type = line.bullet ? "bulletList" : "orderedList";
    const depth = Math.min(line.level ?? 0, open.length);
    const item: DocNode = { type: "listItem", content: [block("paragraph", content, { textAlign: line.align, lineHeight: line.line })] };
    const going = open[depth];
    open = open.slice(0, depth);
    if (going?.type === type && (line.bullet || Number(going.attrs?.start ?? 1) + going.content!.length === number)) {
      going.content!.push(item);
      open.push(going);
      return;
    }
    const list: DocNode = { type, ...(line.bullet || number === 1 ? {} : { attrs: { start: number } }), content: [item] };
    if (depth) open[depth - 1].content!.at(-1)!.content!.push(list);
    else out.push(list);
    open.push(list);
  };

  for (const line of lines) {
    if (line.kind === "table") {
      open = [];
      const cells = line.rows.filter((row) => row.length);
      const width = Math.max(0, ...cells.map((r) => r.length));
      if (!width) continue;
      const cell = (inside: WordLine[] = []): DocNode => {
        const paragraphs = inside.flatMap((l): DocNode[] => (l.kind === "text" ? [block("paragraph", inline(named(l)), { textAlign: l.align, lineHeight: l.line })]
          // A table in a cell: its words stay, its lines cannot.
          : l.rows.map((r) => block("paragraph", inline(r.flatMap((c) => c.flatMap((x): Run[] => (x.kind === "text" ? [...named(x), { t: "text", v: "  " }] : []))))))));
        return { type: "tableCell", content: paragraphs.length ? paragraphs : [{ type: "paragraph" }] };
      };
      out.push({ type: "table", content: cells.map((row) => ({ type: "tableRow", content: Array.from({ length: width }, (_, c) => cell(row[c])) })) });
      // A cell holds only text: its pictures follow the table.
      cells.flat(2).forEach((l) => l.kind === "text" && l.runs.forEach((run) => run.t === "image" && image(run, "center")));
      continue;
    }
    if (line.rule) {
      open = [];
      out.push({ type: "horizontalRule" });
      continue;
    }
    // Centred words in italics right under a picture are its caption: docx.ts writes them so.
    const above = out.at(-1);
    if (above?.type === "picture" && !above.attrs!.caption && line.align === "center" && line.runs.length && line.runs.every((r) => r.t === "text" && r.marks?.join() === "italic")) {
      above.attrs!.caption = line.runs.map((r) => (r.t === "text" ? r.v : "")).join("").trim().slice(0, 500);
      continue;
    }
    const inList = !line.style && (line.bullet || /^\d+[.)]$/.test(line.label ?? ""));
    if (!inList) open = [];
    let part: Run[] = inList ? [] : named(line);
    let wrote = false;
    const flush = (last = false) => {
      // An empty line is kept; the gap beside a picture or a formula of its own is not a line.
      if (part.some((r) => r.t !== "text" || r.v.trim()) || (last && !wrote)) {
        const content = inline(part);
        if (inList && !wrote) listed(line, content);
        else out.push(block(line.style === "title" ? "title" : line.style ? "heading" : "paragraph", content, { ...(typeof line.style === "number" ? { level: line.style } : {}), textAlign: line.align, lineHeight: line.line, indent: line.indent }));
      }
      wrote = true;
      part = [];
    };
    if (inList) part = [...line.runs];
    const pieces = part;
    part = [];
    for (const run of pieces) {
      const apart = run.t === "image" || run.t === "break" || (run.t === "math" && run.block);
      if (!apart) {
        part.push(run);
        continue;
      }
      flush();
      open = [];
      if (run.t === "image") image(run, line.align);
      else if (run.t === "math") out.push({ type: "mathBlock", attrs: { latex: run.latex } });
      else out.push({ type: "pageBreak" });
    }
    flush(true);
  }
  return { content: out, pictures };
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
