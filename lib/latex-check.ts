// What a formula must pass before it is saved: the rules of the server (ContentSchema.IsValidLatex) and KaTeX,
// which the server does not have. Messages are for the teacher.
import katex from "katex";

const MAX_LATEX = 2000;
/** Braces inside braces. Real formulas stay far below; beyond it drawing gets slow. */
const MAX_DEPTH = 40;
// The same expressions as ContentSchema.cs.
const DENIED = /\\(href|url|def|gdef|edef|xdef|let|futurelet|newcommand|renewcommand|providecommand|expandafter|csname|catcode|input|include|includegraphics|htmlClass|htmlId|htmlStyle|htmlData)(?![A-Za-z])/;
const ENVIRONMENT = /\\(begin|end)\{([^{}]*)\}/g;

/** Braces, `$`, environments and \left…\right: null when the structure is whole. */
function structure(latex: string): string | null {
  let depth = 0;
  for (let i = 0; i < latex.length; i++) {
    if (latex[i] === "\\") {
      if (i === latex.length - 1) return "Thừa dấu \\ ở cuối công thức.";
      i++;
    } else if (latex[i] === "{") {
      if (++depth > MAX_DEPTH) return `Công thức lồng quá ${MAX_DEPTH} cấp.`;
    }
    else if (latex[i] === "}" && --depth < 0) return "Thừa dấu }.";
    else if (latex[i] === "$") return "Không dùng dấu $ trong công thức (ký hiệu đô la viết là \\$).";
  }
  if (depth > 0) return "Thiếu dấu }.";

  const open: string[] = [];
  for (const [, kind, name] of latex.matchAll(ENVIRONMENT)) {
    if (kind === "begin") open.push(name);
    else if (open.pop() !== name) return `\\end{${name}} không khớp với \\begin.`;
  }
  if (open.length) return `Thiếu \\end{${open.at(-1)}}.`;
  const count = (expression: RegExp) => latex.match(expression)?.length ?? 0;
  return count(/\\left(?![A-Za-z])/g) === count(/\\right(?![A-Za-z])/g) ? null : "\\left và \\right phải đi thành cặp.";
}

/** A box nobody filled: MathLive's placeholder, an emptied argument, or an empty cell of a matrix or system. */
function hasEmptyBox(latex: string) {
  if (latex.includes("\\placeholder")) return true;
  if (/(\\[dtc]?frac|\\[dt]?binom|\\sqrt(\[[^\]]*\])?|[\^_])\s*\{\s*\}/.test(latex)) return true;
  // An empty second argument; "{}" with a script after it is where a left-hand index sits.
  if (/\}\s*\{\s*\}(?!\s*[\^_])/.test(latex)) return true;
  if (/\\begin\{(cases|aligned|array)\}(\{[^{}]*\})?\s*\\\\|\\\\\s*\\\\/.test(latex)) return true;
  // Innermost matrices first, so that the & of an inner one is not counted in the outer.
  const inner = /\\begin\{([pbvVB]?matrix|cases)\}((?:(?!\\begin\{(?:[pbvVB]?matrix|cases)\})[\s\S])*?)\\end\{\1\}/;
  for (let rest = latex, found = inner.exec(rest); found; rest = rest.replace(inner, "M"), found = inner.exec(rest)) {
    const rows = found[2].split("\\\\");
    if (rows.length > 1 && !rows.at(-1)!.trim()) rows.pop();
    if (rows.some((row) => row.split(/(?<!\\)&/).some((cell) => !cell.trim()))) return true;
  }
  return false;
}

/** The options of the pages that show formulas, but strict about errors. */
const render = (latex: string, display: boolean, output: "html" | "mathml" = "html") =>
  katex.renderToString(latex, { displayMode: display, throwOnError: true, trust: false, maxExpand: 500, strict: "ignore", output });

function katexError(latex: string, display: boolean): string | null {
  try {
    render(latex, display);
    return null;
  } catch (error) {
    const { rawMessage = "", position } = error as { rawMessage?: string; position?: number };
    const unknown = /Undefined control sequence: (\S+)/.exec(rawMessage);
    if (unknown) return `Lệnh ${unknown[1]} không dùng được.`;
    const where = position === undefined || position >= latex.length ? "ở cuối công thức" : `gần "${latex.slice(position, position + 12)}"`;
    if (rawMessage.startsWith("Double ")) return `Hai số mũ hoặc hai chỉ số dưới liền nhau ${where}: hãy bọc phần đầu trong { }.`;
    return `Mã LaTeX sai ${where}.`;
  }
}

/** Why the formula cannot be read, leaving aside boxes still to be filled. Null: it can be drawn. */
export function syntaxError(latex: string, display = false): string | null {
  if (latex.length > MAX_LATEX) return `Công thức dài ${latex.length} ký tự, tối đa ${MAX_LATEX}.`;
  const denied = DENIED.exec(latex);
  if (denied) return `Lệnh \\${denied[1]} không được dùng.`;
  return structure(latex) ?? katexError(latex.replace(/\\placeholder(\{\})?/g, "\\square "), display);
}

/** Why the formula cannot be saved. Null: it can. */
export function checkLatex(latex: string, display = false): string | null {
  if (!latex.trim()) return "Công thức đang trống.";
  return syntaxError(latex, display) ?? (hasEmptyBox(latex) ? "Công thức còn ô trống. Hãy điền hết các ô." : null);
}

/** MathLive's own spellings: its primes are unknown to KaTeX, and its lim sup is better written short. */
export const tidyLatex = (latex: string) =>
  latex
    .replace(/\\operatorname\*\{\\mathrm\{lim\\,(sup|inf)\}\}/g, "\\lim$1")
    .replace(/\\operatorname(\*?)\{\\mathrm\{([A-Za-z]+)\}\}/g, "\\operatorname$1{$2}")
    // Typed "~" in the field is the relation; "\~" is an accent over text.
    .replace(/\\~(\{\})?/g, "\\sim ")
    .replace(/\\(double|triple)prime(?![A-Za-z])/g, (_, many) => "\\prime\\prime" + (many === "triple" ? "\\prime" : ""));

/** Whether two sources are drawn the same: how to tell that the visual editor changed or dropped something. */
export function sameDrawing(a: string, b: string) {
  // MathML says what is drawn; KaTeX's HTML also differs between "x^2" and "x^{2}". The source it carries is left out.
  const meaning = (latex: string) => render(latex, true, "mathml").replace(/<annotation[\s\S]*?<\/annotation>/, "");
  try {
    return meaning(a) === meaning(b);
  } catch {
    return a === b;
  }
}
