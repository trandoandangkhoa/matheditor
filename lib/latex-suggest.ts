// Command suggestions of the LaTeX mode, and the shortcuts that insert a structure. Both reuse the palette's templates.
import { FORMULA_GROUPS } from "./formula-templates.ts";

export type Suggestion = { command: string; name: string; latex: string };

// Commands no button starts with, or whose first button says something narrower.
const MORE: [latex: string, name: string][] = [
  ["\\text{#?}", "Chữ thường"], ["\\mathrm{#?}", "Chữ đứng"], ["\\mathbf{#?}", "Chữ đậm"], ["\\mathbb{#?}", "Chữ viền kép"], ["\\mathcal{#?}", "Chữ hoa kiểu viết tay"],
  ["\\operatorname{#?}", "Tên hàm tự đặt"], ["\\left(#?\\right)", "Ngoặc tự co giãn"], ["\\int_{#?}^{#?}", "Tích phân có cận"], ["\\sum_{#?}^{#?}", "Tổng có cận"], ["\\prod_{#?}^{#?}", "Tích có cận"],
  ["\\lim_{#?}", "Giới hạn"], ["\\min", "Nhỏ nhất"], ["\\max", "Lớn nhất"], ["\\quad", "Khoảng trắng rộng"], ["\\tfrac{#?}{#?}", "Phân số cỡ nhỏ"], ["\\cancel{#?}", "Gạch bỏ"], ["\\underset{#?}{#?}", "Ghi bên dưới"], ["\\overset{#?}{#?}", "Ghi bên trên"],
  ...(["pmatrix", "bmatrix", "vmatrix", "matrix"].map((e) => [`\\begin{${e}}#?&#?\\\\#?&#?\\end{${e}}`, "Ma trận"]) as [string, string][]),
  ["\\begin{cases}#?\\\\#?\\end{cases}", "Hệ phương trình"], ["\\begin{aligned}#?&=#?\\\\&=#?\\end{aligned}", "Nhiều dòng thẳng dấu bằng"], ["\\begin{array}{cc}#?&#?\\\\#?&#?\\end{array}", "Bảng"],
];

/** "\frac{#?}{#?}" is found as "\frac"; an environment by its whole \begin{name}. */
const commandOf = (latex: string) => /^\\begin\{[A-Za-z*]+\}|^\\[A-Za-z]+/.exec(latex)?.[0];

export const SUGGESTIONS: Suggestion[] = (() => {
  const found = new Map<string, Suggestion>();
  const rows = [...MORE.map(([latex, name]) => [name, "", latex]), ...FORMULA_GROUPS.flatMap((g) => g.items)];
  for (const [name, , template] of rows) {
    const command = commandOf(template);
    if (command && !found.has(command)) found.set(command, { command, name, latex: template.replaceAll("#@", "#?") });
  }
  return [...found.values()].sort((a, b) => a.command.length - b.command.length || a.command.localeCompare(b.command));
})();

/** What can finish the command left of the caret; `from` is where that command starts. */
export function suggest(text: string, caret: number, limit = 8): { from: number; items: Suggestion[] } | null {
  // An even run of backslashes is line breaks, not the start of a command.
  const typed = /(\\+)([A-Za-z]*(?:\{[A-Za-z*]*)?)$/.exec(text.slice(0, caret));
  if (!typed || typed[1].length % 2 === 0 || !typed[2] || (typed[2].includes("{") && !typed[2].startsWith("begin{"))) return null;
  const word = "\\" + typed[2];
  const items = [
    ...SUGGESTIONS.filter((s) => s.command.startsWith(word)),
    ...SUGGESTIONS.filter((s) => !s.command.startsWith(word) && s.command.toLowerCase().startsWith(word.toLowerCase())),
  ].slice(0, limit);
  return items.length ? { from: caret - word.length, items } : null;
}

/** Ctrl + key, as in MathType. The panel takes them only while the caret is in the formula. */
export const STRUCTURE_KEYS: Record<string, [latex: string, name: string]> = {
  f: ["\\frac{#@}{#?}", "phân số"],
  r: ["\\sqrt{#@}", "căn bậc hai"],
  h: ["#@^{#?}", "số mũ"],
  l: ["#@_{#?}", "chỉ số dưới"],
  j: ["#@_{#?}^{#?}", "mũ và chỉ số dưới"],
  i: ["\\int_{#?}^{#?}#@\\,\\mathrm{d}x", "tích phân"],
  "9": ["\\left(#@\\right)", "ngoặc tròn"],
};
