// Pasted text that holds LaTeX between $…$, $$…$$, \(…\) or \[…\], or MathML; and pasted pages with either.
import { checkLatex } from "./latex-check.ts";
import { splitMath, type Segment } from "./math.ts";
import { emptyReport, readFormula, type PasteReport } from "./office-math.ts";
import type { DocNode } from "./question-doc.ts";

/** The pieces of a text, or null when it holds no formula. "Giá $5 và $10" is money: a formula has no space inside its dollar signs. */
export function mathPieces(text: string): Segment[] | null {
  const pieces = splitMath(text).map((s): Segment => {
    if (!s.math) return s;
    const latex = s.value.trim();
    const source = s.block ? `$$${s.value}$$` : `$${s.value}$`;
    const formula = (s.block || latex === s.value || text.includes(`\\(${s.value}\\)`)) && !checkLatex(latex, s.block);
    return formula ? { ...s, value: latex } : { math: false, block: false, value: source };
  });
  return pieces.some((s) => s.math) ? pieces : null;
}

/** MathType can copy a formula as MathML in plain text; one that cannot be read stays as it is. */
const withoutMathml = (text: string) =>
  !/<(?:mml:)?math[\s>]/i.test(text) ? text : text.replace(/<\?xml[^>]*\?>\s*|<!--\s*MathType[\s\S]*?-->\s*/g, "").replace(/<(?:mml:)?math[\s>][\s\S]*?<\/(?:mml:)?math>/gi, (markup) => {
    const block = /^<[^>]*\bdisplay\s*=\s*["']block/i.test(markup);
    const read = readFormula(markup, block, emptyReport());
    return "latex" in read ? (block ? `$$${read.latex}$$` : `\\(${read.latex}\\)`) : markup;
  });

/** Paragraphs and formulas for the editor; null leaves the paste to the editor. In a list or table every formula stays in the line. */
export function textToDoc(text: string, inlineOnly: boolean): DocNode[] | null {
  const pieces = mathPieces(withoutMathml(text).replace(/\r\n?/g, "\n"));
  if (!pieces) return null;
  const out: DocNode[] = [];
  let line: DocNode[] = [];
  const flush = () => {
    if (line.length) out.push({ type: "paragraph", content: line });
    line = [];
  };
  for (const piece of pieces) {
    if (piece.math && piece.block && !inlineOnly) {
      flush();
      out.push({ type: "mathBlock", attrs: { latex: piece.value } });
    } else if (piece.math) line.push({ type: "mathInline", attrs: { latex: piece.value } });
    else
      piece.value.split("\n").forEach((part, i) => {
        if (i) flush();
        if (part) line.push({ type: "text", text: part });
      });
  }
  flush();
  return out;
}

/** The same in a pasted page: only text is looked at, and what is written back is an attribute, never markup. */
export function formulasInHtml(page: Document, report: PasteReport = emptyReport()) {
  const element = (latex: string, block: boolean) => {
    const el = page.createElement(block ? "div" : "span");
    el.setAttribute(block ? "data-math-block" : "data-math-inline", "");
    el.setAttribute("data-latex", latex);
    return el;
  };
  const inLine = (el: Element) => !!el.closest("li, td, th");
  // Pages that draw formulas keep the MathML inside, beside what is seen.
  for (const math of page.querySelectorAll("math, mml\\:math")) {
    const host = math.closest(".katex-display") ?? math.closest(".katex, .mwe-math-element, mjx-container") ?? math;
    if (!host.isConnected) continue;
    const block = !inLine(host) && (math.getAttribute("display") === "block" || host.matches(".katex-display"));
    const read = readFormula(math.outerHTML, block, report);
    host.replaceWith("latex" in read ? element(read.latex, block) : read.text);
  }
  // A list item or a cell holds only running text.
  for (const math of page.querySelectorAll("[data-math-block]")) if (inLine(math)) math.replaceWith(element(math.getAttribute("data-latex") ?? "", false));
  const walker = page.createTreeWalker(page.body, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  for (const text of texts) {
    const pieces = mathPieces(text.data);
    if (!pieces) continue;
    text.replaceWith(...pieces.map((piece) => {
      return piece.math ? element(piece.value, false) : piece.value;
    }));
  }
}
