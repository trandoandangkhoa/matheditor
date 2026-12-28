// Formulas pasted from Word (OMML) and from MathType or web pages (MathML) become LaTeX. The way back of omml.ts.
// Plain functions, no DOM: node:test loads them.
import katex from "katex";
import { FORMULA_GROUPS } from "./formula-templates.ts";
import { checkLatex } from "./latex-check.ts";
import { escapeXml, signs as lettersOf } from "./omml.ts";

/** `from` and `to` say where the element stands in the text it was read from. */
export type El = { tag: string; attrs: Record<string, string>; kids: (El | string)[]; from: number; to: number };

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", times: "×", minus: "−", InvisibleTimes: "\u2062", ApplyFunction: "\u2061" };
const decode = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return name ? (NAMED[name] ?? all) : code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

/** Word's HTML and MathML: tags in order, quotes of either kind or none. A stray closing tag is passed over. */
export function parse(source: string): El {
  // Comments leave their room behind, so that places in the text stay true.
  const markup = source.replace(/<!--[\s\S]*?-->/g, (all) => " ".repeat(all.length));
  const root: El = { tag: "", attrs: {}, kids: [], from: 0, to: source.length };
  const open = [root];
  for (const { index, 0: whole, 1: close, 2: name, 3: attrs, 4: self, 5: text } of markup.matchAll(/<(\/?)([a-z][\w:.-]*)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/gi)) {
    const top = open[open.length - 1];
    if (text !== undefined) {
      top.kids.push(decode(text));
      continue;
    }
    const tag = name.replace(/^(?:mml|math):/, "");
    if (close) {
      const at = open.findLastIndex((e) => e.tag === tag);
      if (at > 0) {
        open[at].to = index + whole.length;
        open.length = at;
      }
      continue;
    }
    const el: El = { tag, attrs: Object.fromEntries([...attrs.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)].map((m) => [m[1], decode(m[2] ?? m[3] ?? m[4])])), kids: [], from: index, to: index + whole.length };
    top.kids.push(el);
    if (!self && open.length < 400) open.push(el);
  }
  return root;
}

export const isEl = (kid: El | string): kid is El => typeof kid !== "string";
export const els = (el: El) => el.kids.filter(isEl);
export const plain = (el: El | string): string => (isEl(el) ? el.kids.map(plain).join("") : el);

const FUNCTIONS = new Set(["sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "coth", "ln", "log", "lg", "exp", "lim", "max", "min", "sup", "inf", "det", "dim", "ker", "gcd", "deg", "arg", "Pr"]);
const LETTERS: Record<string, string> = { ℕ: "\\mathbb{N}", ℤ: "\\mathbb{Z}", ℚ: "\\mathbb{Q}", ℝ: "\\mathbb{R}", ℂ: "\\mathbb{C}", ℙ: "\\mathbb{P}" };
const EXTRA: Record<string, string> = {
  "−": "-", "–": "-", "∗": "*", "′": "'", "″": "''", "‴": "'''", "°": "^{\\circ}", "·": "\\cdot ", "•": "\\cdot ", "|": "|", "∣": "\\mid ", "∥": "\\parallel ", "‖": "\\|", "⊥": "\\perp ", "△": "\\triangle ", "⊄": "\\not\\subset ", "∫": "\\int ", "∬": "\\iint ", "∭": "\\iiint ", "∮": "\\oint ", "∯": "\\oiint ", "∰": "\\oiiint ", "∑": "\\sum ", "∏": "\\prod ", "∐": "\\coprod ", "⋃": "\\bigcup ", "⋂": "\\bigcap ", "⋁": "\\bigvee ", "⋀": "\\bigwedge ", "⨁": "\\bigoplus ", "⨂": "\\bigotimes ", "…": "\\ldots ",
  "ϵ": "\\epsilon ", "ε": "\\varepsilon ", "φ": "\\varphi ", "ϕ": "\\phi ", "∆": "\\Delta ", "µ": "\\mu ", "Ω": "\\Omega ", "⟶": "\\longrightarrow ", "⟹": "\\Longrightarrow ", "⟺": "\\Longleftrightarrow ", "⩽": "\\leqslant ", "⩾": "\\geqslant ", "∕": "/", "∶": ":",
  "%": "\\%", "#": "\\#", $: "\\$", "&": "\\&", _: "\\_", "{": "\\{", "}": "\\}", "\\": "\\backslash ", "~": "\\sim ", "^": "\\hat{\\ }", "〈": "\\langle ", "〉": "\\rangle ", "⟨": "\\langle ", "⟩": "\\rangle ", "⌊": "\\lfloor ", "⌋": "\\rfloor ", "⌈": "\\lceil ", "⌉": "\\rceil ", "⟦": "\\llbracket ", "⟧": "\\rrbracket ", "⌢": "\\frown ", "⌣": "\\smile ", "⇌": "\\rightleftharpoons ", "⇄": "\\rightleftarrows ", "⇀": "\\rightharpoonup ", "↼": "\\leftharpoonup ", "‵": "\\backprime ",
  "\u2003": "\\quad ", "\u2002": "\\ ", "\u2004": "\\;", "\u2005": "\\:", "\u2006": "\\,", "\u2009": "\\,", "\u200a": "\\,", "\u00a0": "\\ ",
};
let symbols: Map<string, string> | undefined;
/** The sign for each command on the formula board, as KaTeX itself draws it: one list to keep, not two. */
function signs() {
  if (symbols) return symbols;
  symbols = new Map();
  for (const latex of FORMULA_GROUPS.flatMap((g) => g.items.map((i) => i[2].trim()))) {
    if (!/^\\[A-Za-z]+$/.test(latex)) continue;
    const drawn = /<m[ion][^>]*>([^<]+)<\/m[ion]><\/mrow>/.exec(katex.renderToString(latex, { output: "mathml", throwOnError: false }))?.[1];
    const sign = drawn && decode(drawn);
    if (sign && [...sign].length === 1 && sign > "\u007f" && !symbols.has(sign)) symbols.set(sign, `${latex} `);
  }
  for (const [sign, latex] of Object.entries({ ...LETTERS, ...EXTRA })) symbols.set(sign, latex);
  return symbols;
}

const escapeText = (text: string) => text.replace(/[\\{}$&#%_^~]/g, (c) => ({ "\\": "\\textbackslash ", "^": "\\textasciicircum ", "~": "\\textasciitilde " })[c] ?? `\\${c}`);
/** The space after a word stands outside: before "}" spaces are tidied away. */
const words = (text: string) => (text.trim() ? `\\text{${escapeText(text.trimEnd().replace(/[\s\u2000-\u200a]+/g, " "))}}${/\s$/.test(text) ? "\\ " : ""}` : text ? (EXTRA[text] ?? "\\ ") : "");

type Look = { bold?: boolean; upright?: boolean; script?: string; text?: boolean };

/** The characters of one run. */
function letters(raw: string, look: Look): string {
  // Word breaks its lines anywhere; the letters of mathematical alphabets are plain letters in italics.
  const text = raw.replace(/\s*[\r\n]\s*/g, look.text ? " " : "").replace(/[\u{1d400}-\u{1d7ff}]/gu, (c) => c.normalize("NFKC")).replace(/[\u200b-\u200f\u2060-\u2064\ufeff]/g, "");
  if (look.text) return words(text);
  let out = "";
  for (const [part] of text.matchAll(/[A-Za-z]+|\d+(?:[.,]\d+)*|[^A-Za-z\d]/gu)) {
    if (/^[A-Za-z]/.test(part)) {
      const upright = look.upright && !look.script;
      if (upright && FUNCTIONS.has(part)) out += `\\${part} `;
      else if (look.script) out += `\\${look.script}{${part}}`;
      else if (look.bold) out += upright ? `\\mathbf{${part}}` : `\\boldsymbol{${part}}`;
      else out += upright ? `\\mathrm{${part}}` : part;
    } else if (/^\d/.test(part)) out += look.bold ? `\\mathbf{${part}}` : part.replace(/(\d),(?=\d)/g, "$1{,}");
    else if (part === " ") out += " ";
    else out += signs().get(part) ?? (/\p{L}|\p{M}/u.test(part) ? `\\text{${part}}` : part);
  }
  // "đồng" typed as a formula is one word, not five.
  return out.replace(/(?:\\text\{[^{}]*\}|\\mathrm\{[A-Za-z]+\}|(?<![\\A-Za-z{])[A-Za-z]+(?![A-Za-z}]))*\\text\{[^{}]*\}(?:\\text\{[^{}]*\}|\\mathrm\{[A-Za-z]+\}|[A-Za-z]+)*/g, (all) => `\\text{${all.replace(/\\(?:text|mathrm)\{([^{}]*)\}/g, "$1")}}`);
}

/** Side by side, with the space a command needs before a letter. */
const join = (parts: string[]) => parts.reduce((a, b) => (/\\[A-Za-z]+$/.test(a) && /^[A-Za-z]/.test(b) ? `${a} ${b}` : a + b), "");
const tidy = (latex: string) =>
  latex
    .replace(/(\\[A-Za-z]+) ?\\text\{\u0338\}/g, "\\not$1 ")
    .replace(/\\lim(?: |\\[, ])*\\(sup|inf)(?![A-Za-z])/g, "\\lim$1")
    .replace(/(?: |\\[:, ])*\\mathrm\{mod\}(?: |\\[:, ])*/g, "\\bmod ")
    .replace(/\(\\bmod ([^()]*)\)/g, "\\pmod{$1}")
    .replace(/ {2,}/g, " ")
    // Not the space of "\ ", which is a command.
    .replace(/(?<!\\) (?=[}^_])/g, "")
    .replace(/(?<!\\)\s+$/, "")
    .trimStart();
const arg = (latex: string) => `{${tidy(latex)}}`;
/** What a script hangs on. */
const base = (latex: string) => {
  const t = tidy(latex);
  return /^(?:[A-Za-z]|\d+|\([^(){}&]*\)|\\[A-Za-z]+|\\(?:mathrm|mathbb|mathcal|mathbf|boldsymbol|operatorname\*?|text)\{[^{}]*\}|[)\]|]|'+)$/.test(t) || /^\\left[\s\S]*\\right\S+$/.test(t) && t.indexOf("\\right") === t.lastIndexOf("\\right") ? t : `{${t}}`;
};

const DELIMITERS: Record<string, string> = { "": ".", "(": "(", ")": ")", "[": "[", "]": "]", "{": "\\{", "}": "\\}", "|": "|", "∣": "|", "‖": "\\|", "∥": "\\|", "⟨": "\\langle ", "⟩": "\\rangle ", "〈": "\\langle ", "〉": "\\rangle ", "⌊": "\\lfloor ", "⌋": "\\rfloor ", "⌈": "\\lceil ", "⌉": "\\rceil ", "/": "/" };
const MATRICES: Record<string, string> = { "()": "pmatrix", "[]": "bmatrix", "{}": "Bmatrix", "||": "vmatrix", "‖‖": "Vmatrix" };

/** A fraction without its line; only the brackets of \binom make a common command of it. */
const pile = (num: string, den: string) => `{${tidy(num)}\\atop ${tidy(den)}}`;
/** Whether a text is one group, "{…}". */
function oneGroup(text: string) {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "{") depth++;
    else if (text[i] === "}") depth--;
    if (depth === 0 && i < text.length - 1) return false;
  }
  return text.startsWith("{") && depth === 0;
}

function fenced(open: string, close: string, inner: string) {
  const whole = tidy(inner);
  const halves = whole.slice(1, -1).split("\\atop ");
  if (open + close === "()" && halves.length === 2 && oneGroup(whole)) return `\\binom{${halves[0]}}{${halves[1]}}`;
  const matrix = /^\\begin\{matrix\}([\s\S]*)\\end\{matrix\}$/.exec(whole)?.[1];
  const alone = matrix !== undefined && !matrix.includes("\\begin{matrix}");
  if (alone && MATRICES[open + close]) return `\\begin{${MATRICES[open + close]}}${matrix}\\end{${MATRICES[open + close]}}`;
  // A system: one brace on the left, and at most a value and its condition in each row.
  const rows = /^\\begin\{(matrix|aligned|array)\}(?:\{([lcr]*)\})?([\s\S]*)\\end\{\1\}$/.exec(whole);
  if (open === "{" && !close && rows && !rows[3].includes("\\begin") && rows[3].split("\\\\").every((r) => r.split(/(?<!\\)&/).length <= 2) && (rows[1] !== "aligned" || !/(?<!\\)&/.test(rows[3]))) return `\\begin{cases}${rows[3]}\\end{cases}`;
  const flat = open && close && !/\\(?:d?frac|begin|sqrt|sum|int|i+nt|oint|prod|genfrac|over|under|binom|left|x)|\^\{?\\/.test(whole);
  // A bracket that cannot grow is still a bracket.
  if (DELIMITERS[open] === undefined || DELIMITERS[close] === undefined) return join([letters(open, {}), whole, letters(close, {})]);
  const [l, r] = [DELIMITERS[open], DELIMITERS[close]];
  return flat ? `${l}${whole}${r}` : `\\left${l}${whole}\\right${r}`;
}

const SINGLE: Record<string, string> = { "\u0302": "widehat", "\u0303": "widetilde", "\u0304": "bar", "\u0305": "overline", "\u20d7": "vec", "\u0307": "dot", "\u0308": "ddot", "\u20db": "dddot", "\u20dc": "ddddot", "\u0301": "acute", "\u0300": "grave", "\u030c": "check", "\u0306": "breve", "\u030a": "mathring", "\u20d6": "overleftarrow", "\u20e1": "overleftrightarrow", "\u0311": "arc" };
const SPACING: Record<string, string> = { "^": "\u0302", "ˆ": "\u0302", "~": "\u0303", "˜": "\u0303", "¯": "\u0305", "‾": "\u0305", "―": "\u0305", "_": "\u0305", "ˉ": "\u0304", "→": "\u20d7", "⃗": "\u20d7", "⇀": "\u20d7", "←": "\u20d6", "↔": "\u20e1", "˙": "\u0307", ".": "\u0307", "¨": "\u0308", "´": "\u0301", "`": "\u0300", "ˇ": "\u030c", "˘": "\u0306", "⌢": "\u0311", "⏜": "\u0311" };
function accent(chr: string, inner: string) {
  const name = SINGLE[SPACING[chr] ?? chr];
  if (!name) return `\\overset${arg(letters(chr, {}))}${arg(inner)}`;
  if (name === "arc") return `\\overset{\\frown}${arg(inner)}`;
  const single = [...tidy(inner)].length === 1 || /^\\[A-Za-z]+$/.test(tidy(inner));
  return `\\${single ? name : { vec: "overrightarrow", bar: "overline" }[name] ?? name}${arg(inner)}`;
}

const ARROWS: Record<string, string> = { "→": "rightarrow", "←": "leftarrow", "↔": "leftrightarrow", "⇒": "Rightarrow", "⇐": "Leftarrow", "⇔": "Leftrightarrow" };
/** Something under or over a base that may be a brace, an arrow, a sign with limits or a name. */
function limit(inner: string, mark: string, over: boolean) {
  const b = tidy(inner);
  if (/^\\(?:lim(?:sup|inf)?|max|min|sup|inf|det|gcd|Pr|sum|prod|int|bigcup|bigcap|operatorname\*\{[^{}]*\})$/.test(b) || (over ? /^\\overbrace\{/ : /^\\underbrace\{/).test(b)) return `${b}${over ? "^" : "_"}${arg(mark)}`;
  if (/^\\(?:mathrm|operatorname)\{[a-z ]+\}$/.test(b) && !over) return `\\operatorname*${b.slice(b.indexOf("{"))}_${arg(mark)}`;
  const plainArrow = /^\\(to|(?:left|right|leftright)arrow)$/.exec(b)?.[1];
  if (plainArrow) return `\\x${plainArrow === "to" ? "rightarrow" : plainArrow}${over ? "" : `[${tidy(mark)}]`}{${over ? tidy(mark) : ""}}`;
  const arrow = /^\\x\w+arrow(?=\{)/.exec(b);
  if (arrow && !over) return `${arrow[0]}[${tidy(mark)}]${b.slice(arrow[0].length)}`;
  return `\\${over ? "overset" : "underset"}${arg(mark)}${arg(inner)}`;
}

function grid(rows: string[][], align: string[] = [], lines: boolean[] = [], tight = false) {
  // omml.ts writes a rule between columns as a column of bars.
  const body = rows.map((r) => r.map(tidy).join("&")).join("\\\\");
  const columns = Math.max(0, ...rows.map((r) => r.length));
  const spec = Array.from({ length: columns }, (_, i) => align[i] ?? "c");
  if (tight && spec.every((a, i) => a === (i % 2 ? "l" : "r"))) return `\\begin{aligned}${body}\\end{aligned}`;
  if (!lines.some(Boolean) && spec.every((a) => a === "c")) return `\\begin{matrix}${body}\\end{matrix}`;
  return `\\begin{array}{${spec.map((a, i) => a + (lines[i] ? "|" : "")).join("")}}${body}\\end{array}`;
}

const on = (value: string | undefined) => value !== undefined && !/^(0|off|false)$/.test(value);

/** Word's formula. HTML around the runs carries only bold and italic. */
class Omml {
  private prop(el: El, name: string): string | undefined {
    const find = (from: El): El | undefined => els(from).map((k) => (k.tag === `m:${name}` ? k : /^m:(e|sub|sup|num|den|deg|lim|fName|mr|r)$/.test(k.tag) ? undefined : find(k))).find(Boolean);
    const found = els(el).filter((k) => /Pr$/.test(k.tag)).map(find).find(Boolean);
    return found && (found.attrs["m:val"] ?? "1");
  }

  private part(el: El, name: string, look: Look = {}): string {
    const at = (from: El): string | undefined => {
      for (const kid of els(from)) {
        if (kid.tag === `m:${name}`) return this.all(kid, look);
        const deeper = /^(i|b|span|em|strong|font)$/.test(kid.tag) ? at(kid) : undefined;
        if (deeper !== undefined) return deeper;
      }
      return undefined;
    };
    return at(el) ?? "";
  }

  private each(el: El, name: string): El[] {
    return els(el).flatMap((k) => (k.tag === `m:${name}` ? [k] : /^(i|b|span|em|strong|font)$/.test(k.tag) ? this.each(k, name) : []));
  }

  all(el: El, look: Look = {}): string {
    return join(el.kids.map((kid) => (isEl(kid) ? this.el(kid, look) : "")));
  }

  private run(el: El, look: Look): string {
    const sty = this.prop(el, "sty");
    const scr = this.prop(el, "scr");
    const script = { "double-struck": "mathbb", script: "mathcal", fraktur: "mathfrak", "sans-serif": "mathsf", monospace: "mathtt" }[scr ?? ""];
    const italic = (from: El): boolean => els(from).some((k) => k.tag === "i" || k.tag === "em" || italic(k));
    const next: Look = { bold: look.bold || sty === "b" || sty === "bi", script, text: on(this.prop(el, "nor")), upright: sty === "p" || sty === "b" };
    if (italic(el)) next.upright = false;
    const text = (from: El): string => from.kids.map((k) => (!isEl(k) ? k : /Pr$/.test(k.tag) ? "" : k.tag === "br" ? " " : text(k))).join("");
    return letters(text(el), next);
  }

  private el(el: El, look: Look): string {
    const e = () => this.part(el, "e", look);
    switch (el.tag) {
      case "m:r":
        return this.run(el, look);
      case "b": case "strong":
        return this.all(el, { ...look, bold: true });
      case "m:f": {
        const [num, den, type] = [this.part(el, "num", look), this.part(el, "den", look), this.prop(el, "type")];
        if (type === "noBar") return pile(num, den);
        return type === "lin" || type === "skw" ? `${base(num)}/${base(den)}` : `\\frac${arg(num)}${arg(den)}`;
      }
      case "m:rad": {
        const deg = tidy(this.part(el, "deg", look));
        return `\\sqrt${deg && !on(this.prop(el, "degHide")) ? `[${deg}]` : ""}${arg(e())}`;
      }
      case "m:sSub":
        return `${base(e())}_${arg(this.part(el, "sub", look))}`;
      case "m:sSup":
        return `${base(e())}^${arg(this.part(el, "sup", look))}`;
      case "m:sSubSup":
        return `${base(e())}_${arg(this.part(el, "sub", look))}^${arg(this.part(el, "sup", look))}`;
      case "m:sPre":
        return `{}_${arg(this.part(el, "sub", look))}^${arg(this.part(el, "sup", look))}${e()}`;
      case "m:nary": {
        const chr = this.prop(el, "chr") || "∫";
        const [sub, sup] = [tidy(this.part(el, "sub", look)), tidy(this.part(el, "sup", look))];
        const sign = tidy({ "∑": "\\sum", "∏": "\\prod", "∐": "\\coprod", "⋃": "\\bigcup", "⋂": "\\bigcap", "⋁": "\\bigvee", "⋀": "\\bigwedge", "⨁": "\\bigoplus", "⨂": "\\bigotimes" }[chr] ?? letters(chr, {}));
        const stacked = (sub || sup) && /^\\[io]+nt|^\\i+nt/.test(sign) && this.prop(el, "limLoc") === "undOvr" ? "\\limits" : "";
        return join([`${sign}${stacked}${sub && `_{${sub}}`}${sup && `^{${sup}}`}`, e()]);
      }
      case "m:d": {
        const [open, close, sep] = [this.prop(el, "begChr") ?? "(", this.prop(el, "endChr") ?? ")", this.prop(el, "sepChr") ?? "|"];
        const parts = this.each(el, "e").map((k) => this.all(k, look));
        return fenced(open, close, parts.join(letters(sep, {})));
      }
      case "m:m": {
        const align = this.columns(el);
        let rows = this.each(el, "mr").map((r) => this.each(r, "e").map((c) => this.all(c, look)));
        const bars = (rows[0] ?? []).map((_, i) => i > 0 && rows.every((r) => r[i]?.trim() === "|"));
        const lines = bars.flatMap((bar, i) => (bar ? [] : [bars[i + 1] ?? false]));
        rows = rows.map((r) => r.filter((_, i) => !bars[i]));
        return grid(rows, align.filter((_, i) => !bars[i]), lines, this.prop(el, "cGpRule") === "3");
      }
      case "m:eqArr":
        // Word marks where the lines meet with "&".
        return `\\begin{aligned}${this.each(el, "e").map((k) => tidy(this.all(k, look)).replace(/\\&/g, "&")).join("\\\\")}\\end{aligned}`;
      case "m:func": {
        const name = tidy(this.part(el, "fName", look)).replace(/^\\mathrm(?=\{[A-Za-z]+\}(?:[_^]|$))/, "\\operatorname");
        return join([name, e()]);
      }
      case "m:limLow":
        return limit(e(), this.part(el, "lim", look), false);
      case "m:limUpp":
        return limit(e(), this.part(el, "lim", look), true);
      case "m:acc":
        return accent(this.prop(el, "chr") ?? "\u0302", e());
      case "m:bar":
        return `\\${this.prop(el, "pos") === "top" ? "overline" : "underline"}${arg(e())}`;
      case "m:groupChr": {
        const chr = this.prop(el, "chr") ?? "⏟";
        const top = this.prop(el, "pos") === "top";
        if (chr === "⏟" || chr === "⏞") return `\\${chr === "⏞" ? "overbrace" : "underbrace"}${arg(e())}`;
        if (ARROWS[chr]) return top && chr !== "⇒" && chr !== "⇐" && chr !== "⇔" ? `\\over${ARROWS[chr]}${arg(e())}` : `\\x${ARROWS[chr]}${arg(e())}`;
        return top ? accent(chr, e()) : `\\underset${arg(letters(chr, {}))}${arg(e())}`;
      }
      case "m:borderBox": {
        const inner = e();
        const [up, down] = [on(this.prop(el, "strikeBLTR")), on(this.prop(el, "strikeTLBR"))];
        if (up && /^\\[A-Za-z]+\s*$/.test(inner)) return `\\not${inner}`;
        return up || down || on(this.prop(el, "strikeH")) ? `\\${up && down ? "xcancel" : down ? "bcancel" : up ? "cancel" : "sout"}${arg(inner)}` : `\\boxed${arg(inner)}`;
      }
      case "m:phant":
        return this.prop(el, "show") !== undefined && !on(this.prop(el, "show")) ? `\\phantom${arg(e())}` : e();
      default:
        return /Pr$/.test(el.tag) ? "" : this.all(el, look);
    }
  }

  private columns(el: El): string[] {
    const out: string[] = [];
    const walk = (from: El) => els(from).forEach((k) => {
      if (k.tag === "m:mr") return;
      if (k.tag !== "m:mcPr") return walk(k);
      const read = (name: string) => els(k).find((p) => p.tag === `m:${name}`)?.attrs["m:val"];
      for (let n = Math.min(Number(read("count") ?? 1), 64); n > 0; n--) out.push((read("mcJc") ?? "center")[0]);
    });
    walk(el);
    return out;
  }
}

/** Presentation MathML. */
function mathml(el: El): string {
  const kids = els(el);
  const all = () => join(kids.map(mathml));
  const text = plain(el).replace(/\s+/g, " ").trim();
  const at = (i: number) => (kids[i] ? mathml(kids[i]) : "");
  const has = (i: number) => !!kids[i] && kids[i].tag !== "none" && kids[i].tag !== "mprescripts";
  const variant = el.attrs.mathvariant ?? "";
  switch (el.tag) {
    case "mi": case "mn": {
      if (kids.length) return all();
      const script = /double-struck/.test(variant) ? "mathbb" : /script/.test(variant) ? "mathcal" : /fraktur/.test(variant) ? "mathfrak" : /sans/.test(variant) ? "mathsf" : /monospace/.test(variant) ? "mathtt" : undefined;
      return letters(text.replace(/∣/g, "|").replace(/∥/g, "‖"), { script, bold: /bold/.test(variant), upright: variant ? !/italic/.test(variant) : [...text].length > 1 });
    }
    case "mo":
      return kids.length ? all() : /^[A-Za-z]{2,}$/.test(text) ? letters(text, { upright: true }) : letters(text, {});
    case "mtext":
      return kids.length ? all() : words(decode(plain(el)).replace(/[\r\n]+/g, " "));
    case "mspace": {
      const width = parseFloat(el.attrs.width ?? "0");
      if (!/em$/.test(el.attrs.width ?? "")) return width > 0 ? "\\," : "";
      return width >= 1.9 ? "\\qquad " : width >= 0.9 ? "\\quad " : width >= 0.27 ? "\\;" : width >= 0.2 ? "\\:" : width > 0 ? "\\," : "";
    }
    case "mfrac":
      return /^0(\D|$)/.test(el.attrs.linethickness ?? "") ? pile(at(0), at(1)) : `\\frac${arg(at(0))}${arg(at(1))}`;
    case "msqrt":
      return `\\sqrt${arg(all())}`;
    case "mroot":
      return `\\sqrt[${tidy(at(1))}]${arg(at(0))}`;
    case "msub":
      return `${base(at(0))}_${arg(at(1))}`;
    case "msup":
      return /^'+$/.test(tidy(at(1))) ? `${base(at(0))}${tidy(at(1))}` : `${base(at(0))}^${arg(at(1))}`;
    case "msubsup":
      return `${base(at(0))}_${arg(at(1))}^${arg(at(2))}`;
    case "munder": case "mover": case "munderover": {
      const over = el.tag === "mover";
      const mark = plain(kids[1] ?? "").trim();
      if (el.tag !== "munderover" && kids[1] && (SPACING[mark] || SINGLE[mark] || mark === "⏞" || mark === "⏟")) {
        if (mark === "⏞" || mark === "⏟") return `\\${over ? "overbrace" : "underbrace"}${arg(at(0))}`;
        return over ? accent(mark, at(0)) : SPACING[mark] === "\u0305" ? `\\underline${arg(at(0))}` : `\\underset${arg(at(1))}${arg(at(0))}`;
      }
      if (el.tag === "munderover" && ARROWS[plain(kids[0]).trim()]) return limit(limit(at(0), at(2), true), at(1), false);
      const first = limit(at(0), at(1), over);
      return el.tag === "munderover" ? (/^\\overset|^\\underset/.test(first) ? `\\overset${arg(at(2))}${arg(first)}` : `${first}^${arg(at(2))}`) : first;
    }
    case "mmultiscripts": {
      const split = kids.findIndex((k) => k.tag === "mprescripts");
      const pair = (i: number) => (has(i) ? `_${arg(at(i))}` : "") + (has(i + 1) ? `^${arg(at(i + 1))}` : "");
      return `${split > 0 ? `{}${pair(split + 1)}` : ""}${base(at(0))}${split !== 1 ? pair(1) : ""}`;
    }
    case "mfenced":
      return fenced(el.attrs.open ?? "(", el.attrs.close ?? ")", kids.map(mathml).join(letters((el.attrs.separators ?? ",").trim()[0] ?? "", {})));
    case "mtable": {
      const align = (el.attrs.columnalign ?? "").split(/\s+/).filter(Boolean).map((a) => a[0]);
      const rows = kids.filter((k) => /^ml?a?b?e?l?e?d?tr$/.test(k.tag)).map((r) => els(r).filter((c) => c.tag === "mtd").map((c) => join(els(c).map(mathml))));
      const lines = (el.attrs.columnlines ?? "").split(/\s+/).map((l) => l === "solid" || l === "dashed");
      return grid(rows, align, lines, /^0/.test(el.attrs.columnspacing ?? ""));
    }
    case "menclose": {
      const how = el.attrs.notation ?? "";
      const [up, down] = [how.includes("updiagonal"), how.includes("downdiagonal")];
      const name = up && down ? "xcancel" : up ? "cancel" : down ? "bcancel" : how.includes("horizontalstrike") ? "sout" : how.includes("box") ? "boxed" : "";
      return name ? `\\${name}${arg(all())}` : all();
    }
    case "mphantom":
      return `\\phantom${arg(all())}`;
    case "annotation": case "annotation-xml":
      return "";
    case "mrow": case "mstyle": case "math": {
      // One pair of brackets around the whole row grows with it, and takes a matrix along.
      const [first, last] = [kids[0], kids.at(-1)];
      const mark = (k?: El) => (k?.tag === "mo" ? plain(k).trim() : "");
      const [open, close] = [mark(first), mark(last)];
      const inner = (from: number, to: number) => join(kids.slice(from, to).map(mathml));
      // The first bracket must be closed by the last sign, not by one before it: "(a)(b)".
      let depth = 1;
      const closedEarly = kids.slice(1, -1).some((k) => ("|‖∣∥".includes(open) ? mark(k) === open : (depth += "([{".includes(mark(k) || " ") ? 1 : ")]}".includes(mark(k) || " ") ? -1 : 0) === 0));
      if (kids.length > 2 && open && close && "([{|‖∣∥".includes(open) && ")]}|‖∣∥".includes(close) && !closedEarly) return fenced(open, close, inner(1, -1));
      if (kids.length === 2 && open === "{" && /^(mtable|mrow|mstyle)$/.test(last!.tag)) return fenced("{", "", inner(1, 2));
      return all();
    }
    default:
      return kids.length ? all() : "";
  }
}

/** One formula of Word: what is inside <m:oMath>. */
export const ommlToLatex = (markup: string) => tidy(new Omml().all(parse(markup)));

/** One <math> element. A page that keeps the LaTeX beside it (KaTeX, Wikipedia) has the last word. */
export function mathmlToLatex(markup: string) {
  const source = /<annotation[^>]*encoding=["']application\/x-tex["'][^>]*>([\s\S]*?)<\/annotation>/i.exec(markup)?.[1];
  if (source) {
    const latex = decode(source).trim();
    // Wikipedia wraps its own in {\displaystyle …}.
    return /^\{\\displaystyle\s+([\s\S]*)\}$/.exec(latex)?.[1].trim() ?? latex;
  }
  return tidy(mathml(parse(markup)));
}

/** What a paste found. Nothing is lost in silence: `failed` stays as text, `mathtype` leaves a mark, `changed` may lack something. */
export type PasteReport = { formulas: string[]; failed: number; changed: number; mathtype: number };
export const emptyReport = (): PasteReport => ({ formulas: [], failed: 0, changed: 0, mathtype: 0 });

export const MATHTYPE_MARK = "[công thức MathType]";

/** The LaTeX of one formula, or its words when it cannot be saved as one. */
export function readFormula(markup: string, block: boolean, report: PasteReport): { latex: string } | { text: string } {
  const latex = /<(?:mml:)?math[\s>]/i.test(markup) ? mathmlToLatex(markup) : ommlToLatex(markup);
  const text = plain(parse(markup.replace(/<annotation[\s\S]*?<\/annotation(?:-xml)?>/gi, ""))).replace(/\s+/g, " ").trim();
  if (checkLatex(latex, block)) {
    if (text) report.failed++;
    return { text };
  }
  report.formulas.push(latex);
  const drawn = plain(parse(katex.renderToString(latex, { output: "mathml", throwOnError: false, strict: false }).replace(/<annotation[\s\S]*?<\/annotation>/g, "")));
  if (lettersOf(drawn) !== lettersOf(text)) report.changed++;
  return { latex };
}

const START = "<!--[if gte msEquation 12]>";
const FALLBACK = "<![if !msEquation]>";
/** The end of the conditional part that starts here: Word nests them. */
function conditionalEnd(html: string, from: number) {
  let depth = 0;
  for (const mark of html.slice(from).matchAll(/<!(?:--)?\[(if|endif)[^\]]*\](?:--)?>/g)) {
    depth += mark[1] === "if" ? 1 : -1;
    if (depth === 0) return from + mark.index + mark[0].length;
  }
  return html.length;
}

/** Word keeps its formulas in comments beside a picture of each: they become the editor's own formulas, the pictures go. */
export function officeHtml(html: string, report: PasteReport): string {
  let out = "";
  let at = 0;
  for (let start = html.indexOf(START); start >= 0; start = html.indexOf(START, at)) {
    out += html.slice(at, start);
    at = conditionalEnd(html, start);
    const inner = html.slice(start + START.length, at);
    const block = inner.includes("<m:oMathPara");
    for (const [formula] of inner.matchAll(/<m:oMath(?=[\s>])[\s\S]*?<\/m:oMath>/g)) {
      const read = readFormula(formula, block, report);
      const tag = block ? "div" : "span";
      out += "latex" in read ? `<${tag} data-math-${block ? "block" : "inline"}="" data-latex="${escapeXml(read.latex)}"></${tag}>` : escapeXml(read.text);
    }
    const gap = /^\s*/.exec(html.slice(at, at + 200))![0].length;
    if (html.startsWith(FALLBACK, at + gap)) at = conditionalEnd(html, at + gap);
  }
  // MathType's own objects: the clipboard has only their picture, on the teacher's disk.
  return (out + html.slice(at)).replace(/<!--\[if gte mso 9\]>(?:(?!<!\[endif\])[\s\S])*?ProgID="?Equation\.(?:(?!<!\[endif\])[\s\S])*<!\[endif\]-->/g, () => {
    report.mathtype++;
    return MATHTYPE_MARK;
  });
}

/** What the teacher should know after a paste; null when all went well. */
export function pasteNotice({ failed, changed, mathtype }: PasteReport): string | null {
  const parts = [
    mathtype && `${mathtype} công thức MathType chưa dán được, vì Word chỉ gửi kèm ảnh của chúng. Chỗ đó đang ghi "${MATHTYPE_MARK}". Trong Word, mở thẻ MathType, chọn Convert Equations, đổi sang công thức của Word (OMML) hoặc LaTeX rồi chép lại.`,
    failed && `${failed} công thức chưa đọc được nên được giữ ở dạng chữ. Hãy gõ lại bằng nút Công thức.`,
    changed && `${changed} công thức có thể khác bản gốc. Hãy so lại với tài liệu của bạn.`,
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : null;
}

/** The only formula on the clipboard, for a paste into the formula panel itself. */
export function clipboardFormulas(data: DataTransfer | null): string[] {
  const report = emptyReport();
  const text = data?.getData("text/plain") ?? "";
  const math = text.match(/<(?:mml:)?math[\s>][\s\S]*?<\/(?:mml:)?math>/gi);
  if (math) math.forEach((m) => readFormula(m, true, report));
  else officeHtml(data?.getData("text/html") ?? "", report);
  return report.formulas;
}
