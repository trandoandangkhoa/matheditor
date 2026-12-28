// A test as it goes on paper, for Word and for the printed page alike. Plain functions: node:test loads them.
import type { Block, Segment } from "./blocks.ts";
import type { AnswerKey, Assessment, QuestionContent } from "./types.ts";

export type ExamItem = {
  number: number; type: string; score: number; content: QuestionContent;
  /** Undefined when answers were not asked for, null when the API would not give this one. */
  key?: AnswerKey | null;
};
export type Exam = { title: string; description: string; minutes: number | null; total: number; sections: { title: string; items: ExamItem[] }[] };

export function toExam(value: Assessment, keys?: Map<string, AnswerKey | null>): Exam {
  let number = 0;
  return {
    title: value.title, description: value.description ?? "", minutes: value.policy.duration_minutes ?? null, total: value.total_score,
    sections: value.sections.map((s) => ({
      title: s.title ?? "",
      items: s.items.map((i) => ({ number: ++number, type: i.question_type, score: i.score, content: i.content, ...(keys ? { key: keys.get(i.id) ?? null } : {}) })),
    })),
  };
}

export const letterOf = (type: string, key: string) => (type === "TRUE_FALSE" ? `${key})` : `${key}.`);

/** The answer in one line; empty for an essay, whose guide follows. */
export function answerText({ type, key }: ExamItem) {
  if (key === null) return "không có quyền xem đáp án";
  if (!key) return "";
  if (type === "TRUE_FALSE") return Object.entries(key.statement_truth ?? {}).map(([k, v]) => `${k}) ${v ? "Đúng" : "Sai"}`).join("; ");
  if (key.correct_option_keys) return key.correct_option_keys.join(", ");
  // Stored with a point, written with a comma as in class.
  const comma = (n: string) => n.replace(".", ",");
  return (key.accepted_answers ?? []).map((a) => (a.match === "NUMERIC" ? comma(a.value) : a.value) + (a.tolerance ? ` (sai số ${comma(String(a.tolerance))})` : "")).join("; ");
}

/** About how many letters wide a formula is drawn: of a fraction or a matrix only the widest line counts. */
function mathWidth(latex: string): number {
  const bare = latex.replace(/\\(?:left|right|displaystyle|,|;|!|:)/g, "").replace(/\\(?:begin|end)\{[^}]*\}(?:\{[lcr|]*\})?/g, "");
  if (/\\\\/.test(bare)) return Math.max(...bare.split("\\\\").map(mathWidth));
  return bare.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, (_, a, b) => (a.length > b.length ? a : b)).replace(/\\(sin|cos|tan|cot|lim|log|ln|max|min|exp|det)(?![A-Za-z])/g, "$1").replace(/\\[A-Za-z]+/g, "x").replace(/[{}^_&\s]/g, "").length;
}
/** Signs and the room around them are wider than letters of text. */
const MATH = 1.35;
const lineWidth = (segments: Segment[]) => segments.reduce((sum, s) => sum + (s.t === "math" ? MATH * mathWidth(s.latex) : s.v.length), 0);

/** Options side by side, as on printed tests: four short ones in a row, two middling ones, else one under another. */
export function columnsFor(options: { blocks: Block[] }[]): 1 | 2 | 4 {
  const widths = options.map(({ blocks }) => {
    if (blocks.length === 0) return 0;
    const [only] = blocks;
    if (blocks.length > 1 || (only.type !== "text" && only.type !== "math_block")) return Infinity;
    return only.type === "math_block" ? MATH * mathWidth(only.latex) : only.segments.some((s) => s.t !== "math" && s.v.includes("\n")) ? Infinity : lineWidth(only.segments);
  });
  const widest = Math.max(0, ...widths);
  return widest <= 14 && options.length === 4 ? 4 : widest <= 32 ? 2 : 1;
}

/** A file name Windows accepts, made from a title. */
export const fileName = (title: string) => title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100).replace(/[. ]+$/, "") || "De kiem tra";
