// LaTeX to Word's own editable formulas (OMML), by way of the MathML that KaTeX writes: what the page shows is what
// Word gets, and there is one reader of LaTeX. Plain functions: node:test loads them.
import katex from "katex";

/** `notes` name what Word cannot show the way the page does; null when the LaTeX cannot be read at all. */
export type Converted = { omml: string; notes: string[] };

type El = { tag: string; attrs: Record<string, string>; kids: El[]; text: string };

export const escapeXml = (text: string) =>
  // Control characters are not allowed in XML, not even escaped: one would make Word refuse the whole file.
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITIES[name] ?? all)));

/** Reads the well-formed XML that KaTeX writes; not a general parser. */
function parse(xml: string): El {
  const root: El = { tag: "", attrs: {}, kids: [], text: "" };
  const open = [root];
  for (const [, close, tag, attrs, self, text] of xml.matchAll(/<(\/?)([a-z]+)((?:\s+[\w:]+="[^"]*")*)\s*(\/?)>|([^<]+)/gi)) {
    const top = open[open.length - 1];
    if (text !== undefined) top.text += unescape(text);
    else if (close) open.pop();
    else {
      const el: El = { tag, attrs: Object.fromEntries([...attrs.matchAll(/([\w:]+)="([^"]*)"/g)].map(([, k, v]) => [k, unescape(v)])), kids: [], text: "" };
      top.kids.push(el);
      if (!self) open.push(el);
    }
  }
  return root;
}

const APPLY = "\u2061";
/** An empty box in Word is a dotted square that prints; this prints nothing. */
const NOTHING = "\u200b";
const NARY = "∫∬∭∮∯∰∑∏∐⋃⋂⋁⋀⨁⨂⨀⨄⨆";
/** What ends the reach of a sum or an integral. */
const RELATION = /^[=≠<>≤≥⩽⩾≈≡∼≃≅→⇒⇔⟹⟺⟶∈∉⊂⊆,;:]$/;
const ACCENTS: Record<string, string> = {
  "^": "\u0302", "ˆ": "\u0302", "~": "\u0303", "˜": "\u0303", "⃗": "\u20d7", "→": "\u20d7", "←": "\u20d6", "↔": "\u20e1", "˙": "\u0307", "¨": "\u0308",
  "ˊ": "\u0301", "´": "\u0301", "ˋ": "\u0300", "`": "\u0300", "˘": "\u0306", "ˇ": "\u030c", "˚": "\u030a", "ˉ": "\u0304", "¯": "\u0304", ".": "\u0307",
};
const COLORS: Record<string, string> = { red: "FF0000", blue: "0000FF", green: "008000", orange: "FFA500", purple: "800080", black: "000000", gray: "808080", grey: "808080", brown: "A52A2A", pink: "FFC0CB", cyan: "00FFFF", magenta: "FF00FF", teal: "008080", violet: "EE82EE" };
const SCRIPTS: Record<string, string> = { "double-struck": "double-struck", script: "script", fraktur: "fraktur", "sans-serif": "sans-serif", monospace: "monospace" };

const val = (tag: string, value: string) => `<m:${tag} m:val="${escapeXml(value)}"/>`;
const wrap = (tag: string, inner: string) => `<m:${tag}>${inner || run(NOTHING)}</m:${tag}>`;

type Style = { sty?: "p" | "b" | "i" | "bi"; scr?: string; text?: boolean; color?: string; size?: number };
function run(text: string, { sty = "p", scr, text: words, color, size }: Style = {}) {
  const props = words ? "<m:nor/>" : `${scr ? val("scr", scr) : ""}${val("sty", sty)}`;
  const bold = sty === "b" || sty === "bi" ? "<w:b/>" : "";
  const italic = sty === "i" || sty === "bi" ? "<w:i/>" : "";
  return `<m:r><m:rPr>${props}</m:rPr><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>${bold}${italic}${color ? `<w:color w:val="${color}"/>` : ""}${size ? `<w:sz w:val="${size}"/>` : ""}</w:rPr><m:t xml:space="preserve">${escapeXml(text)}</m:t></m:r>`;
}

/** A letter or a sign; for \overset, \mathop and the like KaTeX puts whole expressions inside one. */
const TOKENS = ["mi", "mo", "mn", "mtext"];
const only = (el: El): El => (["mrow", "mstyle", "mpadded", ...TOKENS].includes(el.tag) && el.kids.length === 1 && !el.attrs.mathcolor ? only(el.kids[0]) : el);
const isMo = (el: El | undefined, text?: string) => el?.tag === "mo" && (text === undefined || el.text === text);
const isFence = (el: El | undefined) => isMo(el) && el!.attrs.fence === "true";
/** The letters of a name such as "sin", when the element is one written as a function. */
const applied = (el: El): boolean => (["msub", "msup", "msubsup", "munder", "mover", "munderover"].includes(el.tag) ? applied(el.kids[0]) : el.tag === "mrow" && isMo(el.kids.at(-1), APPLY));
/** KaTeX writes the bars of |x| and ‖v‖ with the letters of "divides" and "parallel". */
const bars = (text: string) => text.normalize("NFC").replace(/∣/g, "|").replace(/∥/g, "‖");
const width = (em = "") => (/^([-+]?[\d.]+)em$/.exec(em) ? parseFloat(em) : 0);
const plain = (el: El): string => el.text + el.kids.map(plain).join("");

class Writer {
  notes = new Set<string>();
  color?: string;
  /** How small Word draws a fraction here: full size up to 0, smaller at 1 (running text) and at 2 (a fraction in one of those). */
  private level: number;
  /** Inside \dfrac or \displaystyle: a fraction keeps its full size. */
  private full = false;
  private size?: number;

  constructor(display: boolean) {
    // On a line of its own a fraction and one inside it are both full size, in a table too.
    this.level = display ? -1 : 1;
  }

  /** Word has no \dfrac: it shrinks the two halves, so their letters are set larger by as much. Sizes for text of 12 points. */
  private half(el: El) {
    const { level, full, size } = this;
    if (full && level > 0) this.size = level === 1 ? 33 : 40;
    this.level = level + 1;
    this.full = false;
    const out = this.el(el);
    Object.assign(this, { level, full, size });
    return out;
  }

  run(text: string, style: Style = {}) {
    return run(text, { color: this.color, size: this.size, ...style });
  }

  /** Neighbours, where a function, a sum or an integral takes what follows it as its argument. */
  row(kids: El[]): string {
    let out = "";
    for (let i = 0; i < kids.length; i++) {
      const el = kids[i];
      const next = kids[i + 1];
      // "sin" and the mark that applies it, side by side.
      if (isMo(next, APPLY) && el.tag === "mi") {
        const end = this.argument(kids, i + 2);
        out += this.func(this.el(el), kids.slice(i + 2, end));
        i = end - 1;
      } else if (applied(el)) {
        const end = this.argument(kids, i + 1);
        out += this.func(this.el(el), kids.slice(i + 1, end));
        i = end - 1;
      } else if (this.sign(el)) {
        let end = i + 1;
        // Not past the "=", but past the comma of f(x, y).
        for (let depth = 0; end < kids.length; end++) {
          const mark = kids[end].tag === "mo" ? kids[end].text : "";
          if (/^[([{]$/.test(mark)) depth++;
          else if (/^[)\]}]$/.test(mark) && --depth < 0) break;
          else if (depth === 0 && RELATION.test(mark)) break;
        }
        out += this.nary(el, kids.slice(i + 1, end));
        i = end - 1;
      } else out += this.el(el);
    }
    return out;
  }

  /** Where the argument that starts here ends: one pair of brackets, or what is written without a sign between ("2a"). */
  argument(kids: El[], start: number) {
    const first = kids[start];
    if (!first) return start;
    if (first.tag === "mo" && !first.kids.length) {
      if (first.text !== "(") return start;
      let end = start;
      for (let depth = 0; end < kids.length; end++) {
        if (isMo(kids[end], "(")) depth++;
        if (isMo(kids[end], ")") && --depth === 0) return end + 1;
      }
      return start;
    }
    if (applied(first) || isMo(kids[start + 1], APPLY) || this.sign(first)) return start;
    let end = start + 1;
    while (end < kids.length && ["mi", "mn", "msup", "msub", "msubsup"].includes(kids[end].tag) && !applied(kids[end]) && !isMo(kids[end + 1], APPLY) && !this.sign(kids[end])) end++;
    return end;
  }

  func(name: string, argument: El[]) {
    // Without an argument it stays a plain name.
    return argument.length ? `<m:func>${wrap("fName", name)}${wrap("e", this.row(argument))}</m:func>` : name;
  }

  /** The sign of a sum or integral, alone or with its limits. */
  sign(el: El): string | null {
    const base = only(["msub", "msup", "msubsup", "munder", "mover", "munderover"].includes(el.tag) && el.attrs.accent !== "true" ? el.kids[0] : el);
    return base.tag === "mo" && NARY.includes(base.text) && base.text ? base.text : null;
  }

  nary(el: El, operand: El[]) {
    const [, first, second] = el.kids;
    const low = /^(msub|munder)/.test(el.tag) ? first : undefined;
    const high = /^(msup|mover)$/.test(el.tag) ? first : second;
    const at = el.tag.startsWith("munder") || el.tag === "mover" ? "undOvr" : "subSup";
    return `<m:nary><m:naryPr>${val("chr", this.sign(el)!)}${val("limLoc", at)}${val("grow", "1")}${val("subHide", low ? "0" : "1")}${val("supHide", high ? "0" : "1")}</m:naryPr>`
      + `<m:sub>${low ? this.el(low) : ""}</m:sub><m:sup>${high ? this.el(high) : ""}</m:sup>${wrap("e", this.row(operand))}</m:nary>`;
  }

  el(el: El): string {
    const { tag, kids, attrs, text } = el;
    if (kids.length && TOKENS.includes(tag)) {
      // "mod" between two numbers: a sign made of letters needs room of its own.
      const room = tag === "mo" && /^\p{L}+$/u.test(plain(el)) ? this.run("\u2005") : "";
      return room + this.row(kids) + room;
    }
    switch (tag) {
      case "math": case "semantics": case "mpadded":
        return this.row(kids.filter((k) => k.tag !== "annotation"));
      case "mrow":
        return isFence(kids[0]) || isFence(kids.at(-1)) ? this.fenced(kids) : this.row(kids);
      case "mstyle": {
        if (attrs.displaystyle) {
          const outer = this.full;
          this.full = attrs.displaystyle === "true";
          const out = this.row(kids);
          this.full = outer;
          return out;
        }
        if (!attrs.mathcolor) return this.row(kids);
        const outer = this.color;
        const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(attrs.mathcolor)?.[1];
        const color = hex ? (hex.length === 3 ? hex.replace(/./g, "$&$&") : hex).toUpperCase() : COLORS[attrs.mathcolor.toLowerCase()];
        if (!color) this.notes.add(`màu "${attrs.mathcolor}"`);
        this.color = color ?? outer;
        const out = this.row(kids);
        this.color = outer;
        return out;
      }
      case "mi": {
        const variant = attrs.mathvariant ?? ([...text].length === 1 ? "italic" : "normal");
        const bold = variant.startsWith("bold");
        const script = Object.keys(SCRIPTS).find((name) => variant.endsWith(name));
        return this.run(bars(text), { sty: bold ? (variant.includes("italic") ? "bi" : "b") : variant === "italic" ? "i" : "p", scr: script && SCRIPTS[script] });
      }
      case "mn":
        return this.run(text, attrs.mathvariant?.startsWith("bold") ? { sty: "b" } : {});
      case "mo":
        if (text === APPLY || !text) return "";
        // A sign crossed out: one letter where Unicode has it, else crossed out by Word.
        if (text.normalize("NFC").includes("\u0338")) return `<m:borderBox><m:borderBoxPr>${["hideTop", "hideBot", "hideLeft", "hideRight", "strikeBLTR"].map((n) => val(n, "1")).join("")}</m:borderBoxPr>${wrap("e", this.run(text.replace("\u0338", "")))}</m:borderBox>`;
        // As a sign of relation ("A | B") it keeps its own letter, and the room around it.
        return this.run(attrs.fence === "true" || attrs.stretchy === "false" ? bars(text) : text.normalize("NFC"));
      case "mtext":
        return this.run(text, { text: true, sty: attrs.mathvariant?.startsWith("bold") ? "b" : "p" });
      case "mspace": {
        const w = width(attrs.width);
        if (attrs.mathbackground && w > 0) this.notes.add("đường kẻ (\\rule)");
        return w >= 0.9 ? this.run("\u2003".repeat(Math.round(w))) : w >= 0.45 ? this.run("\u2002") : w >= 0.1 ? this.run("\u2009") : "";
      }
      case "mfrac":
        return `<m:f><m:fPr>${val("type", parseFloat(attrs.linethickness ?? "1") === 0 ? "noBar" : "bar")}</m:fPr>${wrap("num", this.half(kids[0]))}${wrap("den", this.half(kids[1]))}</m:f>`;
      case "msqrt":
        return `<m:rad><m:radPr>${val("degHide", "1")}</m:radPr><m:deg/>${wrap("e", this.row(kids))}</m:rad>`;
      case "mroot":
        return `<m:rad><m:radPr>${val("degHide", "0")}</m:radPr>${wrap("deg", this.el(kids[1]))}${wrap("e", this.el(kids[0]))}</m:rad>`;
      case "msub": case "msup": case "msubsup":
        return this.scripts(el);
      case "mover": case "munder":
        return this.stacked(kids[0], kids[1], tag === "mover", attrs);
      case "munderover":
        if (this.sign(el)) return this.nary(el, []);
        return `<m:limLow>${wrap("e", this.stacked(kids[0], kids[2], true, {}))}${wrap("lim", this.el(kids[1]))}</m:limLow>`;
      case "mtable":
        return this.table(el);
      case "menclose": {
        const how: Record<string, string> = { updiagonalstrike: "strikeBLTR", downdiagonalstrike: "strikeTLBR", horizontalstrike: "strikeH", verticalstrike: "strikeV" };
        const strikes = attrs.notation.split(/\s+/).flatMap((n) => how[n] ?? []);
        const sides = attrs.notation.split(/\s+/).filter(Boolean);
        // The outer lines of a table.
        if (sides.every((n) => ["top", "bottom", "left", "right"].includes(n)))
          return `<m:borderBox><m:borderBoxPr>${[["top", "Top"], ["bottom", "Bot"], ["left", "Left"], ["right", "Right"]].filter(([n]) => !sides.includes(n)).map(([, n]) => val(`hide${n}`, "1")).join("")}</m:borderBoxPr>${wrap("e", this.row(kids))}</m:borderBox>`;
        if (!strikes.length && attrs.notation !== "box") {
          this.notes.add(`khung "${attrs.notation}"`);
          return this.row(kids);
        }
        const hidden = strikes.length ? ["hideTop", "hideBot", "hideLeft", "hideRight"].map((n) => val(n, "1")).join("") + ["strikeH", "strikeV", "strikeBLTR", "strikeTLBR"].filter((n) => strikes.includes(n)).map((n) => val(n, "1")).join("") : "";
        return `<m:borderBox>${hidden && `<m:borderBoxPr>${hidden}</m:borderBoxPr>`}${wrap("e", this.row(kids))}</m:borderBox>`;
      }
      case "mphantom":
        return `<m:phant><m:phantPr>${val("show", "0")}</m:phantPr>${wrap("e", this.row(kids))}</m:phant>`;
      default:
        this.notes.add(`thành phần "${tag}"`);
        return kids.length ? this.row(kids) : this.run(text);
    }
  }

  /** \left( … \right), \left\{ … \right., and what stands between \middle bars. */
  fenced(kids: El[]) {
    const [first, last] = [kids[0], kids.at(-1)!];
    const from = isFence(first) ? 1 : 0;
    const to = kids.length - (kids.length > from && isFence(last) ? 1 : 0);
    const parts: El[][] = [[]];
    let middle = "";
    for (const kid of kids.slice(from, to)) {
      // Word knows one separator for all of a pair of brackets.
      if (isFence(kid) && (!middle || middle === kid.text)) {
        middle = kid.text;
        parts.push([]);
      } else parts.at(-1)!.push(kid);
    }
    const chr = (c: string) => c.replace("∣", "|").replace("∥", "‖");
    return `<m:d><m:dPr>${val("begChr", from ? chr(first.text) : "")}${middle && val("sepChr", chr(middle))}${val("endChr", to < kids.length ? chr(last.text) : "")}${val("grow", "1")}</m:dPr>${parts.map((p) => wrap("e", this.row(p))).join("")}</m:d>`;
  }

  scripts({ tag, kids }: El) {
    let base = this.el(kids[0]);
    const low = tag === "msup" ? undefined : kids[1];
    let high: El | undefined = tag === "msup" ? kids[1] : kids[2];
    if (high) {
      // Word draws a prime at its own height: in a superscript it would be raised twice.
      const marks = high.tag === "mrow" ? high.kids : [high];
      const primes = marks.findIndex((k) => !isMo(k, "′"));
      const count = primes < 0 ? marks.length : primes;
      if (count) base += this.run("′".repeat(count));
      const rest = marks.slice(count);
      if (count) high = rest.length ? { tag: "mrow", attrs: {}, kids: rest, text: "" } : undefined;
      else if (plain(high) === "∘") {
        // The degree sign is a letter of its own.
        base += this.run("°");
        high = undefined;
      }
    }
    if (low && high) return `<m:sSubSup>${wrap("e", base)}${wrap("sub", this.el(low))}${wrap("sup", this.el(high))}</m:sSubSup>`;
    if (low) return `<m:sSub>${wrap("e", base)}${wrap("sub", this.el(low))}</m:sSub>`;
    if (high) return `<m:sSup>${wrap("e", base)}${wrap("sup", this.el(high))}</m:sSup>`;
    return base;
  }

  /** Something over or under something else: an accent, a bar, a brace, an arrow with words, or a limit. */
  stacked(base: El, mark: El, over: boolean, attrs: Record<string, string>): string {
    const sign = only(mark);
    const body = only(base);
    if (sign.tag === "mo") {
      // A Vietnamese letter that KaTeX took apart ("ì" is "ı" under "ˋ") goes together again.
      const letter = over && attrs.accent === "true" && ACCENTS[sign.text] ? this.letter(body) : null;
      if (letter) return this.run((letter + ACCENTS[sign.text]).normalize("NFC"), { text: true });
      if ("‾_¯ˉ‗―".includes(sign.text) && sign.text && (sign.attrs.stretchy === "true" || !over)) return `<m:bar><m:barPr>${val("pos", over ? "top" : "bot")}</m:barPr>${wrap("e", this.el(base))}</m:bar>`;
      if (over && attrs.accent === "true" && ACCENTS[sign.text]) return `<m:acc><m:accPr>${val("chr", ACCENTS[sign.text])}</m:accPr>${wrap("e", this.el(base))}</m:acc>`;
      const arc = { "⌢": "⏜", "⌣": "⏝" }[sign.text];
      if (arc) return `<m:groupChr><m:groupChrPr>${val("chr", arc)}${val("pos", over ? "top" : "bot")}${val("vertJc", over ? "bot" : "top")}</m:groupChrPr>${wrap("e", this.el(base))}</m:groupChr>`;
      if (sign.attrs.stretchy === "true") return `<m:groupChr><m:groupChrPr>${val("chr", sign.text)}${val("pos", over ? "top" : "bot")}${val("vertJc", over ? "bot" : "top")}</m:groupChrPr>${wrap("e", this.el(base))}</m:groupChr>`;
    }
    // A long arrow with words: the arrow grows with them.
    if (body.tag === "mo" && body.attrs.stretchy === "true" && body.attrs.minsize)
      return `<m:groupChr><m:groupChrPr>${val("chr", body.text)}${val("pos", over ? "bot" : "top")}${val("vertJc", over ? "top" : "bot")}</m:groupChrPr>${wrap("e", this.el(mark))}</m:groupChr>`;
    return over ? `<m:limUpp>${wrap("e", this.el(base))}${wrap("lim", this.el(mark))}</m:limUpp>` : `<m:limLow>${wrap("e", this.el(base))}${wrap("lim", this.el(mark))}</m:limLow>`;
  }

  /** A letter of a text with the accents it has so far, else null. */
  letter(el: El): string | null {
    if (el.tag === "mtext") return el.text.replace("ı", "i").replace("ȷ", "j");
    if (el.tag !== "mover" || el.attrs.accent !== "true") return null;
    const base = this.letter(only(el.kids[0]));
    return base && base + (ACCENTS[only(el.kids[1]).text] ?? "");
  }

  table({ kids, attrs }: El) {
    const rows = kids.filter((k) => k.tag === "mtr");
    const columns = Math.max(...rows.map((r) => r.kids.length));
    const align = (attrs.columnalign ?? "center").split(" ");
    const lines = (attrs.columnlines ?? "").split(" ");
    // Word's matrices have no lines: a column of bars stands for one.
    const barred = Array.from({ length: columns }, (_, i) => i < columns - 1 && /solid|dashed/.test(lines[i] ?? ""));
    const jc = Array.from({ length: columns }, (_, i) => align[i] ?? align.at(-1)!).flatMap((a, i) => (barred[i] ? [a, "center"] : [a]));
    const cells = (row: El) => Array.from({ length: columns }, (_, i) => wrap("e", row.kids[i] ? this.row(row.kids[i].kids) : "") + (barred[i] ? wrap("e", this.run("|")) : "")).join("");
    // "=" under "=": the columns of aligned equations touch.
    const tight = columns > 1 && (attrs.columnspacing ?? "").split(" ").every((s) => width(s) === 0) ? val("cGpRule", "3") + val("cGp", "0") : "";
    const matrix = (jc: string[], rows: string[]) => `<m:m><m:mPr>${val("plcHide", "1")}${tight}<m:mcs>${jc.map((a) => `<m:mc><m:mcPr>${val("count", "1")}${val("mcJc", a)}</m:mcPr></m:mc>`).join("")}</m:mcs></m:mPr>${rows.map((r) => `<m:mr>${r}</m:mr>`).join("")}</m:m>`;
    const drawn = rows.map(cells);
    const rules = (attrs.rowlines ?? "").split(" ").map((l) => /solid|dashed/.test(l));
    if (!rules.some(Boolean)) return matrix(jc, drawn);
    // Word has no line between rows: what stands above one becomes a table of its own with a bar under it.
    const parts: string[][] = [[]];
    drawn.forEach((row, i) => {
      parts.at(-1)!.push(row);
      if (rules[i] && i < drawn.length - 1) parts.push([]);
    });
    if (columns > 1) this.notes.add("các cột thẳng hàng tuyệt đối ở hai bên đường kẻ ngang");
    return matrix([jc.every((a) => a === jc[0]) ? jc[0] : "center"], parts.map((part, i) => wrap("e", i < parts.length - 1 ? `<m:bar><m:barPr>${val("pos", "bot")}</m:barPr>${wrap("e", matrix(jc, part))}</m:bar>` : matrix(jc, part))));
  }
}

/** The letters and digits of a text, in one order: accents aside, the same before and after. */
export const signs = (text: string) => [...text.replace(/[\u02b0-\u02ff]/g, "").replace(/ı/g, "i").replace(/ȷ/g, "j").normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "")].sort().join("");

/** One formula as the inside of <m:oMath>. */
export function toOmml(latex: string, display = false): Converted | null {
  let markup: string;
  try {
    markup = katex.renderToString(latex, { output: "mathml", displayMode: display, throwOnError: true, trust: false, strict: false, maxExpand: 500 });
  } catch {
    return null;
  }
  const writer = new Writer(display);
  const span = parse(markup.replace(/<annotation[\s\S]*?<\/annotation>/g, "")).kids[0];
  const omml = writer.el(span.kids[0]);
  // Should a construction not known here lose something, the teacher is told rather than left to find it.
  const kept = signs([...omml.matchAll(/<m:t[^>]*>([^<]*)</g)].map((m) => unescape(m[1])).join(""));
  if (signs(plain(span.kids[0])) !== kept) writer.notes.add("một phần nội dung");
  return { omml, notes: [...writer.notes] };
}
