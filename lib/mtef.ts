// Formulas of MathType and of Word's old Equation Editor, embedded in a document: an OLE file whose "Equation Native"
// stream holds MTEF. They become MathML, which office-math.ts already turns into LaTeX. Plain functions: node:test loads them.
import { escapeXml } from "./omml.ts";

/** One stream of an OLE compound file, or null when the file is not one or has no such stream. */
export function oleStream(file: Uint8Array, name: string): Uint8Array | null {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.length < 512 || view.getUint32(0) !== 0xd0cf11e0) return null;
  const power = view.getUint16(30, true);
  if (power < 7 || power > 16) return null;
  const size = 1 << power;
  const u32 = (at: number) => (at + 4 <= file.length ? view.getUint32(at, true) : 0xffffffff);
  const start = (sector: number) => (sector + 1) * size;
  const LAST = 0xfffffffa; // from here up a number is a mark, not a sector
  // Where the allocation table itself lies: 109 places in the header, more in a chain.
  const table: number[] = [];
  for (let i = 0; i < 109; i++) table.push(u32(76 + 4 * i));
  for (let next = u32(68), n = 0; next < LAST && n < 1000; n++) {
    for (let i = 0; i < size / 4 - 1; i++) table.push(u32(start(next) + 4 * i));
    next = u32(start(next) + size - 4);
  }
  const follow = (sector: number) => u32(start(table[Math.floor(sector / (size / 4))] ?? LAST) + 4 * (sector % (size / 4)));
  const chain = (first: number, next: (n: number) => number) => {
    const out: number[] = [];
    // A chain that bites its own tail ends when it is longer than the file could be.
    for (let at = first; at < LAST && out.length <= file.length / 64; at = next(at)) out.push(at);
    return out;
  };
  const gather = (pieces: Uint8Array[], length: number) => {
    const out = new Uint8Array(pieces.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    for (const piece of pieces) {
      out.set(piece, at);
      at += piece.length;
    }
    return out.subarray(0, length);
  };
  const read = (first: number, length = Infinity) => gather(chain(first, follow).map((s) => file.subarray(start(s), start(s) + size)), length);

  const directory = read(u32(48));
  const entries = new DataView(directory.buffer, directory.byteOffset, directory.byteLength);
  let root = 0;
  for (let at = 0; at + 128 <= directory.length; at += 128) {
    const letters = Math.max(0, Math.min(entries.getUint16(at + 64, true), 64) / 2 - 1);
    const title = Array.from({ length: letters }, (_, i) => String.fromCharCode(entries.getUint16(at + 2 * i, true))).join("");
    const [first, length] = [entries.getUint32(at + 116, true), entries.getUint32(at + 120, true)];
    if (at === 0) root = first;
    if (title !== name || entries.getUint8(at + 66) !== 2) continue;
    if (length >= u32(56)) return read(first, length);
    // A short stream lives in pieces of 64 bytes inside the root's own.
    const small = read(root);
    const links = read(u32(60));
    const next = new DataView(links.buffer, links.byteOffset, links.byteLength);
    return gather(chain(first, (n) => (4 * n + 4 <= links.length ? next.getUint32(4 * n, true) : LAST)).map((n) => small.subarray(n * 64, n * 64 + 64)), length);
  }
  return null;
}

/** What a formula is made of: signs, lines of things, and frames ("templates") with lines in them. */
type Sign = { kind: "char"; face: number; code: number; marks: number[]; font?: string; old?: boolean };
type Line = { kind: "line"; items: Item[] };
type Item = Sign | Line | { kind: "template"; selector: number; variation: number; slots: Item[] } | { kind: "pile"; align: number; lines: Item[] } | { kind: "matrix"; align: number; rows: number; columns: number; lines: number[]; cells: Item[] };

const FACE = { text: 1, function: 2, variable: 3, lower: 4, upper: 5, symbol: 6, vector: 7, number: 8, far: 12, space: 24 };
class Unreadable extends Error {}

class Reader {
  private at = 0;
  private depth = 0;
  private old = false;
  private bytes: Uint8Array;
  private fonts: string[] = [];
  private styles: { font: number; look: number }[] = [];
  /** Fonts of the named faces (text, variable...), by number. */
  private faces: number[] = [];
  /** The fonts of Equation Editor 3, by the number its signs give. */
  private oldFonts = new Map<number, string>();

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  private byte() {
    if (this.at >= this.bytes.length) throw new Unreadable("end");
    return this.bytes[this.at++];
  }
  private word() {
    return this.byte() | (this.byte() << 8);
  }
  /** Mostly one byte; 255 says that two follow. */
  private count() {
    const n = this.byte();
    return n === 255 ? this.word() : n;
  }
  private name() {
    let out = "";
    for (let c = this.byte(); c; c = this.byte()) out += String.fromCharCode(c);
    return out;
  }

  equation(): Line {
    const version = this.byte();
    if (version !== 3 && version !== 5) throw new Unreadable(`version ${version}`);
    this.old = version === 3;
    this.at += 4;
    if (!this.old) {
      this.name();
      this.byte();
    }
    return { kind: "line", items: this.list() };
  }
  /** Bytes read so far. */
  get length() {
    return this.at;
  }

  private nudge(options: number) {
    if (!(options & 8)) return;
    const [dx, dy] = [this.byte(), this.byte()];
    // Too far for one byte each: two of two bytes follow.
    if (dx === 128 && dy === 128) this.at += 4;
  }
  private ruler() {
    this.at += 3 * this.byte();
  }

  /** Things up to the mark that ends them. */
  private list(): Item[] {
    if (++this.depth > 200) throw new Unreadable("depth");
    const out: Item[] = [];
    for (;;) {
      // The outermost list of a cut stream may lack its end.
      if (this.depth === 1 && this.at >= this.bytes.length) break;
      const tag = this.byte();
      const type = this.old ? tag & 15 : tag;
      if (type === 0) break;
      const item = this.record(type, this.old ? tag >> 4 : 0);
      if (item) out.push(item);
    }
    this.depth--;
    return out;
  }

  private record(type: number, flags: number): Item | null {
    const options = this.old || type > 6 ? flags : this.byte();
    if (type >= 1 && type <= 6) this.nudge(options);
    switch (type) {
      case 1: {
        if (options & 4) this.word();
        if (options & 2) this.record(this.byte() & 15, 0);
        return { kind: "line", items: options & 1 ? [] : this.list() };
      }
      case 2:
        return this.char(options);
      case 3: {
        const selector = this.byte();
        let variation = this.byte();
        if (!this.old && variation & 128) variation = (variation & 127) | (this.byte() << 8);
        this.byte();
        const slots = this.list();
        return this.old ? modern(selector, variation, slots) : { kind: "template", selector, variation, slots };
      }
      case 4: {
        const align = this.byte();
        this.byte();
        if (options & 2) this.record(this.byte() & 15, 0);
        return { kind: "pile", align, lines: this.list() };
      }
      case 5: {
        this.byte();
        const align = this.byte();
        this.byte();
        const [rows, columns] = [this.byte(), this.byte()];
        const parts = (n: number) => {
          const packed = Array.from({ length: Math.ceil((n + 1) / 4) }, () => this.byte());
          return Array.from({ length: n + 1 }, (_, i) => (packed[i >> 2] >> (2 * (i & 3))) & 3);
        };
        parts(rows);
        const lines = parts(columns);
        return { kind: "matrix", align, rows, columns, lines, cells: this.list() };
      }
      case 7:
        this.ruler();
        return null;
      case 8:
        if (this.old) {
          const face = this.byte();
          this.byte();
          this.oldFonts.set(face, this.name());
        } else this.styles.push({ font: this.count(), look: this.byte() });
        return null;
      case 9: {
        const size = this.byte();
        if (size === 101) this.word();
        else if (size === 100) this.at += 3;
        else this.byte();
        return null;
      }
      case 10: case 11: case 12: case 13: case 14:
        return null;
      case 15:
        this.count();
        return null;
      case 16: {
        const kind = this.byte();
        this.at += kind & 1 ? 8 : 6;
        if (kind & 4) this.name();
        return null;
      }
      case 17:
        this.count();
        this.fonts.push(this.name());
        return null;
      case 18:
        this.preferences();
        return null;
      case 19:
        this.name();
        return null;
      default:
        // Later versions say how long what they added is.
        if (type < 100) throw new Unreadable(`record ${type}`);
        this.at += this.count();
        return null;
    }
  }

  private char(options: number): Sign {
    const face = this.byte() - 128;
    const plain = this.old || !(options & 32);
    let code = plain ? this.word() : 0;
    if (!this.old) {
      const place = options & 4 ? this.byte() : options & 16 ? this.word() : 0;
      if (!plain) code = place;
    }
    const marks: number[] = [];
    if (options & (this.old ? 2 : 1))
      for (let tag = this.byte(); tag; tag = this.byte()) {
        const type = this.old ? tag & 15 : tag;
        if (type !== 6) {
          this.record(type, this.old ? tag >> 4 : 0);
          continue;
        }
        this.nudge(this.old ? tag >> 4 : this.byte());
        marks.push(this.byte());
      }
    return { kind: "char", face, code, marks, old: this.old, font: this.old ? this.oldFonts.get(-face) : this.fonts[((face < 0 ? this.styles[-face - 1]?.font : this.faces[face]) ?? 0) - 1] };
  }

  /** Sizes and spaces, written in half bytes, then the fonts of the faces. */
  private preferences() {
    this.byte();
    for (let k = 0; k < 2; k++) {
      let left = this.byte();
      for (let half = 0, b = 0; left > 0; half++) {
        if (half % 2 === 0) b = this.byte();
        if ((half % 2 ? b & 15 : b >> 4) === 15) left--;
      }
    }
    const faces = this.byte();
    for (let face = 1; face <= faces; face++) {
      this.faces[face] = this.count();
      if (this.faces[face]) this.byte();
    }
  }
}

/** Equation Editor 3 numbered its frames in another way. */
function modern(selector: number, variation: number, slots: Item[]): Item {
  const as = (to: number, how = variation): Item => ({ kind: "template", selector: to, variation: how, slots });
  const limits = [0, 0x10, 0x30, 0x20];
  // "Both sides" came first in its counting.
  const sides = [3, 1, 2][variation] ?? 3;
  if (selector <= 7) return as(selector, sides);
  if (selector <= 12) return as(9);
  switch (selector) {
    case 13: return as(10);
    case 14: return as(11);
    case 15: return as([28, 27, 29][variation] ?? 29, 0);
    case 16: return as(12);
    case 17: return as(13);
    case 18: case 19: case 20: return as(14, [0x10, 0x20, 0x30][selector - 18] | (variation ? 8 : 4));
    case 21: case 22: case 23: return as(15, (selector - 20) | limits[Math.min(variation, 2)]);
    case 24: case 25: case 26: return as(15, (selector - 23) | 0x40 | limits[variation === 0 ? 1 : 2]);
    case 27: return as(24, 1);
    case 28: return as(24, 0);
    case 29: case 31: case 33: case 35: case 37: return as(16 + (selector - 29) / 2, 0x40 | (variation === 0 ? 0x10 : variation === 1 ? 0x30 : 0));
    case 30: case 32: case 34: case 36: case 38: return as(16 + (selector - 30) / 2, variation === 0 ? 0x10 : 0x30);
    case 39: return as(23, limits[[1, 3, 2][variation] ?? 1]);
    case 40: return as(26);
    case 41: return as(11, variation | 2);
    case 42: return as(21, limits[[3, 1, 2][variation] ?? 2]);
    case 43: return as(22, 0x40 | limits[[3, 1, 2][variation] ?? 2]);
    case 44: return as([28, 27, 29][variation] ?? 29, 1);
    case 45: return as(30, sides);
    case 46: return as(31, 4 | (variation + 1));
    case 47: return as(31, variation + 1);
    case 48: return as(34);
    default: throw new Unreadable(`frame ${selector}`);
  }
}

const row = (inner: string) => `<mrow>${inner}</mrow>`;
const mo = (sign: string) => `<mo>${escapeXml(sign)}</mo>`;
/** MathType's own code points, in the private part of Unicode, as its translators to TeX name them. */
const PRIVATE: Record<number, string> = {
  0xe90b: "⫆", 0xe90c: "⫅", 0xe922: "⪋", 0xe92d: "⪌", 0xe92e: "∣", 0xe92f: "∥", 0xe930: "⩽", 0xe931: "⩾", 0xe932: "⪅", 0xe933: "⪆", 0xe938: "⪯", 0xe939: "⪰", 0xea06: "≰", 0xea07: "≱",
  0xea11: "≁", 0xea2e: "∤", 0xea2f: "∦", 0xea30: "≰", 0xea31: "≱", 0xea34: "⪇", 0xea35: "⪈", 0xea38: "⋠", 0xea39: "⋡", 0xea42: "⊊", 0xea43: "⊋", 0xea44: "⫋", 0xea45: "⫌", 0xed02: "ȷ", 0xed10: "d", 0xed11: "e", 0xed12: "i", 0xed13: "j", 0xed16: "D",
};
/** Widths in em. The first is the mark lines are aligned at. */
const SPACES: Record<number, number> = { 0xef00: 0, 0xef01: 0, 0xef02: 0.167, 0xef03: 0.222, 0xef04: 0.278, 0xef05: 1, 0xef06: 2, 0xef07: 0, 0xef08: 0 };
/** Letters of the mathematical alphabets: where each begins, and with which letter. */
const ALPHABETS: [number, number, string, string][] = [
  [0xf000, 26, "A", "fraktur"], [0xf01a, 26, "a", "fraktur"], [0xf080, 26, "A", "double-struck"], [0xf09a, 26, "a", "double-struck"], [0xf0c0, 10, "0", "double-struck"], [0xf100, 26, "A", "script"], [0xf11a, 26, "a", "script"],
];
/** The letters of the font Symbol, from 0x20 and from 0xA0. */
const SYMBOL = [
  " !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_‾αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼",
  "€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪\u0000〉∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭",
].map((s) => [...s]);
/** A letter by its place in the font Symbol, which Word and Equation Editor write as 0xF0.. */
export const symbolLetter = (place: number) => {
  const c = place & 0xff;
  return (c >= 0xa0 ? SYMBOL[1][c - 0xa0] : SYMBOL[0][c - 0x20])?.replace("\u0000", "") ?? "";
};

/** A mark over (or under) one sign. */
const OVER: Record<number, string> = { 2: "˙", 3: "¨", 4: "⃛", 8: "~", 9: "^", 11: "→", 12: "←", 13: "↔", 14: "⇀", 15: "↼", 17: "¯", 19: "⌢", 20: "⌣", 24: "⃜" };
const UNDER: Record<number, string> = { 25: ".", 26: "¨", 29: "_", 30: "~", 31: "⌢", 32: "⌣", 33: "→", 34: "←", 35: "↔", 36: "⇀", 37: "↼" };
const PRIMES: Record<number, string> = { 5: "′", 6: "″", 7: "‵", 18: "‴" };
const STRIKES: Record<number, string> = { 10: "updiagonalstrike", 16: "horizontalstrike", 21: "updiagonalstrike downdiagonalstrike", 22: "updiagonalstrike", 23: "downdiagonalstrike" };

class Writer {
  /** Signs that had to be guessed at, or letters of an old Vietnamese font: the reader is asked to compare. */
  doubtful = false;

  /** The lines of a frame, without the signs that draw the frame itself. */
  private slots(items: Item[]) {
    return items.filter((i) => i.kind !== "char");
  }
  private signs(items: Item[]) {
    return items.filter((i): i is Sign => i.kind === "char").map((c) => this.letter(c));
  }

  private letter({ code, font, old, face }: Sign) {
    if (code >= 0xf020 && code <= 0xf0ff && (/^Symbol$/i.test(font ?? "") || (old && face >= FACE.lower && face <= FACE.symbol))) return symbolLetter(code);
    if (code > 0x7f && font && /^(\.Vn|VNI|Vn)/i.test(font)) this.doubtful = true;
    if (code >= 0xe000 && code < 0xf900) {
      const alphabet = ALPHABETS.find(([from, size]) => code >= from && code < from + size);
      if (alphabet) return String.fromCharCode(alphabet[2].charCodeAt(0) + code - alphabet[0]);
      if (PRIVATE[code] === undefined) this.doubtful = true;
      return PRIVATE[code] ?? "";
    }
    return code < 32 ? "" : String.fromCharCode(code);
  }

  /** Signs side by side; scripts hang on what stands before them. */
  items(items: Item[]): string {
    const out: string[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === "line") {
        if (item.items.length) out.push(this.items(item.items));
        continue;
      }
      if (item.kind === "pile" || item.kind === "matrix") {
        out.push(this.table(item));
        continue;
      }
      if (item.kind === "template") {
        const { selector, variation } = item;
        if (selector < 27 || selector > 29) {
          out.push(this.template(item));
          continue;
        }
        const [low, high] = this.slots(item.slots).map((s) => this.items([s]));
        const before = variation & 1;
        if (before) {
          // In front of the next thing, whatever it is.
          const next = items[i + 1];
          const base = next && next.kind !== "template" ? this.items([next]) : "<mrow></mrow>";
          if (next && next.kind !== "template") i++;
          out.push(`<mmultiscripts>${row(base)}<mprescripts/>${low ? row(low) : "<none/>"}${high ? row(high) : "<none/>"}</mmultiscripts>`);
          continue;
        }
        const base = this.base(out);
        if (low && high) out.push(`<msubsup>${base}${row(low)}${row(high)}</msubsup>`);
        else if (low || high) out.push(low ? `<msub>${base}${row(low)}</msub>` : `<msup>${base}${row(high)}</msup>`);
        else out.push(base);
        continue;
      }
      // Runs of one kind are one word or one number.
      const { face } = item;
      const run = (same: (next: Sign) => boolean) => {
        let text = this.letter(item);
        if (item.marks.length) return text;
        for (let next = items[i + 1]; next?.kind === "char" && !next.marks.length && same(next); next = items[i + 1]) {
          text += this.letter(next);
          i++;
        }
        return text;
      };
      const space = SPACES[item.code];
      if (space !== undefined || (item.code === 0x20 && face !== FACE.text)) {
        if (space) out.push(`<mspace width="${space}em"/>`);
        continue;
      }
      const digit = (code: number) => code >= 48 && code <= 57;
      let made: string;
      if (face === FACE.text || face === FACE.far) made = `<mtext>${escapeXml(run((n) => n.face === FACE.text || n.face === FACE.far))}</mtext>`;
      else if (face === FACE.function) {
        const text = run((n) => n.face === FACE.function && /[A-Za-z]/.test(this.letter(n)));
        made = /^[A-Za-z]/.test(text) ? `<mi mathvariant="normal">${text}</mi>` : mo(text);
      } else if (digit(item.code)) {
        let text = run((n) => digit(n.code));
        // "1,5" and "1.5" are one number.
        for (let [mark, next] = [items[i + 1], items[i + 2]]; !item.marks.length && mark?.kind === "char" && next?.kind === "char" && (mark.code === 44 || mark.code === 46) && !mark.marks.length && digit(next.code) && !next.marks.length; [mark, next] = [items[i + 1], items[i + 2]]) {
          text += this.letter(mark);
          i++;
          text += run((n) => digit(n.code) && n !== item).slice(1);
        }
        made = `<mn${face === FACE.vector ? ' mathvariant="bold"' : ""}>${text}</mn>`;
      } else {
        const text = this.letter(item);
        if (!text) continue;
        const letter = /\p{L}/u.test(text);
        const alphabet = ALPHABETS.find(([from, size]) => item.code >= from && item.code < from + size);
        const variant = alphabet && !item.old && !/^Symbol$/i.test(item.font ?? "") ? alphabet[3] : face === FACE.vector ? "bold" : face === FACE.upper || (letter && face === FACE.symbol) ? "normal" : face < 0 ? "normal" : "italic";
        made = letter || variant === "double-struck" ? `<mi mathvariant="${/[ℕℤℚℝℂℙ]/.test(text) ? "normal" : variant}">${escapeXml(text)}</mi>` : mo(text);
      }
      out.push(this.marked(made, item.marks));
    }
    return out.join("");
  }

  /** The last thing written: for a closing bracket all of its pair would be right, but the bracket alone looks the same. */
  private base(out: string[]) {
    const last = out.pop();
    return last === undefined ? "<mrow></mrow>" : row(last);
  }

  private marked(made: string, marks: number[]) {
    return marks.reduce((inner, mark) => {
      if (PRIMES[mark]) return `<msup>${row(inner)}${mo(PRIMES[mark])}</msup>`;
      if (OVER[mark]) return `<mover accent="true">${row(inner)}${mo(OVER[mark])}</mover>`;
      if (UNDER[mark]) return `<munder>${row(inner)}${mo(UNDER[mark])}</munder>`;
      if (STRIKES[mark]) return `<menclose notation="${STRIKES[mark]}">${inner}</menclose>`;
      this.doubtful = true;
      return inner;
    }, made);
  }

  private template({ selector, variation, slots }: Extract<Item, { kind: "template" }>): string {
    const lines = this.slots(slots).map((s) => this.items([s]));
    const signs = this.signs(slots);
    const [main = "", second = "", third = ""] = lines;
    const over = (mark: string) => `<mover accent="true">${row(main)}${mo(mark)}</mover>`;
    const under = (mark: string) => `<munder>${row(main)}${mo(mark)}</munder>`;
    const limits = (base: string, low: string, high: string, stacked: boolean) => {
      const [a, b, c] = stacked ? ["munder", "mover", "munderover"] : ["msub", "msup", "msubsup"];
      return low && high ? `<${c}>${base}${row(low)}${row(high)}</${c}>` : low ? `<${a}>${base}${row(low)}</${a}>` : high ? `<${b}>${base}${row(high)}</${b}>` : base;
    };
    if (selector <= 9) {
      const usual = ["⟨⟩", "()", "{}", "[]", "||", "‖‖", "⌊⌋", "⌈⌉", "⟦⟧"][selector] ?? "";
      const [open, close] = selector <= 8 ? [variation & 1 ? (signs[0] ?? usual[0]) : "", variation & 2 ? (signs[variation & 1] ?? usual[1]) : ""]
        : [signs[0] ?? "()[]"[variation & 3], signs[1] ?? "()[]"[(variation >> 4) & 3]];
      return `<mfenced open="${escapeXml(open ?? "")}" close="${escapeXml(close ?? "")}" separators="">${row(main)}</mfenced>`;
    }
    if (selector >= 15 && selector <= 22) {
      const sign = signs.join("");
      return `${limits(mo(sign), second, third, !!(variation & 0x40))}${main}`;
    }
    switch (selector) {
      case 10:
        return second ? `<mroot>${row(main)}${row(second)}</mroot>` : `<msqrt>${main}</msqrt>`;
      case 11:
        // A slash only between single things: "a+b/c" would be another value.
        return variation & 2 && [main, second].every((s) => /^<m[in][^>]*>[^<]*<\/m[in]>$/.test(s)) ? `${row(main)}${mo("/")}${row(second)}` : `<mfrac>${row(main)}${row(second)}</mfrac>`;
      case 12:
        return variation & 1 ? `<munder>${row(under("_"))}${mo("_")}</munder>` : under("_");
      case 13:
        return variation & 1 ? `<mover accent="true">${row(over("¯"))}${mo("¯")}</mover>` : over("¯");
      case 14: {
        const sign = variation & 1 ? "⇄" : variation & 2 ? "⇌" : ["→", "←", "→", "↔"][(variation >> 4) & 3];
        const [top, bottom] = lines.length > 1 ? [main, second] : variation & 4 ? [main, ""] : ["", main];
        return limits(`<mo stretchy="true">${sign}</mo>`, bottom, top, true);
      }
      case 23:
        return limits(row(main), second, third, true);
      case 24: case 25: {
        const top = !!(variation & 1);
        const brace = selector === 24 ? (top ? "⏞" : "⏟") : top ? "⎴" : "⎵";
        const base = top ? over(brace) : under(brace);
        return second ? limits(base, top ? "" : second, top ? second : "", true) : base;
      }
      case 26:
        return second ? `<mover>${row(`<mo>)</mo>${over("¯")}`)}${row(second)}</mover>` : `<mo>)</mo>${over("¯")}`;
      case 30:
        return `${variation & 1 ? `${mo("⟨")}${main}${mo("|")}` : ""}${variation & 2 ? `${variation & 1 ? second : `${mo("|")}${main || second}`}${mo("⟩")}` : ""}`;
      case 31: {
        const sign = variation & 8 ? (variation & 1 ? "↼" : "⇀") : ["→", "←", "→", "↔"][variation & 3];
        return variation & 4 ? under(sign) : over(sign);
      }
      case 32:
        return over("~");
      case 33:
        return over("^");
      case 34:
        return over("⌢");
      case 36: {
        const how = [[1, "horizontalstrike"], [2, "updiagonalstrike"], [4, "downdiagonalstrike"]].flatMap(([bit, n]) => (variation & (bit as number) ? [n] : []));
        return `<menclose notation="${how.join(" ")}">${main}</menclose>`;
      }
      case 37:
        // LaTeX has the whole box only.
        if ((variation & 0x1e) !== 0x1e) {
          this.doubtful = true;
          return main;
        }
        return `<menclose notation="box">${main}</menclose>`;
      default:
        throw new Unreadable(`frame ${selector}`);
    }
  }

  private table(item: Extract<Item, { kind: "pile" | "matrix" }>): string {
    const cell = (inner: Item) => `<mtd>${this.items([inner])}</mtd>`;
    const align = { 1: "left", 3: "right" }[item.align] ?? "center";
    if (item.kind === "pile") {
      const lines = this.slots(item.lines);
      if (item.align === 4 && lines.length > 1) {
        // Lines that meet at their first sign of relation.
        const halves = lines.map((l) => {
          const all = l.kind === "line" ? l.items : [l];
          const at = all.findIndex((i) => i.kind === "char" && /[=<>≠≤≥≈≡∼≅⇔⇒→∈]/.test(this.letter(i)));
          return at < 0 ? [all, []] : [all.slice(0, at), all.slice(at)];
        });
        return `<mtable columnalign="right left" columnspacing="0em">${halves.map((h) => `<mtr>${h.map((part) => `<mtd>${this.items(part)}</mtd>`).join("")}</mtr>`).join("")}</mtable>`;
      }
      return lines.length === 1 ? this.items(lines) : `<mtable columnalign="${align}">${lines.map((l) => `<mtr>${cell(l)}</mtr>`).join("")}</mtable>`;
    }
    const cells = this.slots(item.cells);
    const rows = Array.from({ length: item.rows }, (_, r) => `<mtr>${cells.slice(r * item.columns, (r + 1) * item.columns).map(cell).join("")}</mtr>`);
    const rules = item.lines.slice(1, -1).map((l) => (l ? "solid" : "none"));
    return `<mtable columnalign="${Array.from({ length: item.columns }, () => align).join(" ")}"${rules.some((l) => l === "solid") ? ` columnlines="${rules.join(" ")}"` : ""}>${rows.join("")}</mtable>`;
  }
}

/** MathML of one MTEF equation; `length` is how many bytes it took. Null when it cannot be read. */
export function mtefToMathml(bytes: Uint8Array): { mathml: string; doubtful: boolean; length: number } | null {
  const reader = new Reader(bytes);
  try {
    const equation = reader.equation();
    const writer = new Writer();
    return { mathml: `<math>${writer.items(equation.items)}</math>`, doubtful: writer.doubtful, length: reader.length };
  } catch (error) {
    if (error instanceof Unreadable || error instanceof RangeError) return null;
    throw error;
  }
}

/** The formula of an embedded MathType or Equation Editor object, as the file in the document holds it. */
export function equationObject(file: Uint8Array) {
  const native = oleStream(file, "Equation Native");
  if (!native || native.length < 33) return null;
  // Its own header says how long it is.
  return mtefToMathml(native.subarray(new DataView(native.buffer, native.byteOffset).getUint16(0, true)));
}
