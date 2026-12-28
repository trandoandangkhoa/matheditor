// The variation table of design BangBienThien: stored source (Content.Domain/DrawingSchema.cs), layout and checks.
import { isLabel } from "./solid.ts";

export type At = "none" | "zero" | "undefined";
export type Sign = "+" | "-";
export type Stop = { x: string; at: At; y: string; y2?: string };
export type Variation = { variable: string; function: string; stops: Stop[]; signs: Sign[] };

const stop = (x: string, at: At, y: string, y2?: string): Stop => (y2 === undefined ? { x, at, y } : { x, at, y, y2 });
const table = (stops: Stop[], signs: Sign[]): Variation => ({ variable: "x", function: "y", stops, signs });

export const SAMPLES: { id: string; name: string; make: () => Variation }[] = [
  { id: "cubic", name: "Bậc ba", make: () => table([stop("-∞", "none", "-∞"), stop("-1", "zero", "4"), stop("1", "zero", "0"), stop("+∞", "none", "+∞")], ["+", "-", "+"]) },
  { id: "rational", name: "Phân thức", make: () => table([stop("-∞", "none", "2"), stop("-1", "undefined", "+∞", "-∞"), stop("+∞", "none", "2")], ["+", "+"]) },
  { id: "quartic", name: "Trùng phương", make: () => table([stop("-∞", "none", "+∞"), stop("-1", "zero", "0"), stop("0", "zero", "1"), stop("1", "zero", "0"), stop("+∞", "none", "+∞")], ["-", "+", "-", "+"]) },
];

export const flip = (v: Variation, i: number): Variation => ({ ...v, signs: v.signs.map((s, j) => (j === i ? (s === "+" ? "-" : "+") : s)) });

export function setStop(v: Variation, i: number, patch: Partial<Stop>): Variation {
  return {
    ...v,
    stops: v.stops.map((s, j) => {
      if (j !== i) return s;
      const next = { ...s, ...patch };
      return stop(next.x, next.at, next.y, next.at === "undefined" ? next.y2 ?? "" : undefined);
    }),
  };
}

/** A new stop inside interval `i`; both halves keep its sign. */
export function addStop(v: Variation, i: number): Variation {
  if (v.stops.length >= 8) return v;
  return { ...v, stops: v.stops.toSpliced(i + 1, 0, stop("", "zero", "")), signs: v.signs.toSpliced(i, 0, v.signs[i]) };
}

/** Removes stop `i`; the two intervals beside it become one with the sign on its left. */
export function removeStop(v: Variation, i: number): Variation {
  if (v.stops.length <= 2) return v;
  const stops = v.stops.toSpliced(i, 1).map((s, j, all) => (s.at === "undefined" && (j === 0 || j === all.length - 1) ? stop(s.x, "none", s.y) : s));
  return { ...v, stops, signs: v.signs.toSpliced(i === v.signs.length ? i - 1 : i, 1) };
}

export const toSource = (v: Variation) => ({ kind: "variation", v: 1, ...v });

/** Null for anything the server would not have taken. */
export function parseVariation(source: unknown): Variation | null {
  const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  const only = (v: object, keys: string[]) => Object.keys(v).every((k) => keys.includes(k));
  if (!object(source) || source.kind !== "variation" || source.v !== 1 || !only(source, ["kind", "v", "variable", "function", "stops", "signs"])) return null;
  const { variable, stops, signs } = source;
  if (!isLabel(variable) || !isLabel(source.function) || !Array.isArray(stops) || stops.length < 2 || stops.length > 8) return null;
  const good = stops.every((s, i) => object(s) && only(s, ["x", "at", "y", "y2"]) && isLabel(s.x) && isLabel(s.y)
    && (s.at === "undefined" ? i > 0 && i < stops.length - 1 && isLabel(s.y2) : (s.at === "none" || s.at === "zero") && s.y2 === undefined));
  if (!good || !Array.isArray(signs) || signs.length !== stops.length - 1 || !signs.every((s) => s === "+" || s === "-")) return null;
  return { variable, function: source.function, stops: (stops as Stop[]).map((s) => ({ ...s })), signs: [...signs] };
}

/** True when every box is something the server takes. */
export const isComplete = (v: Variation) => parseVariation(toSource(v)) !== null;

export const shown = (text: string) => text.replaceAll("-", "−");
/** y -> y′, f(x) -> f′(x). */
export const derivative = (name: string) => name.replace(/^([^(]*)(.*)$/, "$1′$2");

function number(text: string) {
  const t = text.trim().replaceAll("−", "-").replace(",", ".");
  if (!/^[+-]?(\d+(\.\d+)?|∞)$/.test(t)) return null;
  return t.endsWith("∞") ? (t.startsWith("-") ? -Infinity : Infinity) : Number(t);
}

/** Typed values that contradict a sign. Only where both ends are plain numbers or infinities. */
export function contradictions(v: Variation): string[] {
  return v.signs.flatMap((sign, i) => {
    const from = v.stops[i], to = v.stops[i + 1];
    const first = from.y2 ?? from.y, last = to.y;
    const a = number(first), b = number(last);
    if (a === null || b === null || (sign === "+" ? a < b : a > b)) return [];
    return [`Trên khoảng (${shown(from.x)}; ${shown(to.x)}) dấu là ${shown(sign)} nhưng giá trị đi từ ${shown(first)} đến ${shown(last)}.`];
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Layout, in logical pixels

export const HEIGHT = 320, TOP = 148, BOTTOM = 292, FONT = 22, COLUMN = 100;
const textWidth = (text: string) => text.length * 12;

export type Value = { x: number; y: number; text: string };
export type Arrow = { from: [number, number]; to: [number, number] };

export function layout(v: Variation) {
  const { stops, signs } = v;
  const n = stops.length;
  // Room an arrow leaves on each side of a stop for the value written there.
  const left = stops.map((s) => (s.at === "undefined" ? textWidth(s.y) + 22 : Math.max(30, textWidth(s.y) / 2 + 12)));
  const right = stops.map((s) => (s.at === "undefined" ? textWidth(s.y2 ?? "") + 22 : Math.max(30, textWidth(s.y) / 2 + 12)));
  const column = Math.max(COLUMN, Math.max(textWidth(v.variable), textWidth(v.function), textWidth(derivative(v.function))) + 24);
  const gaps = signs.map((_, i) => Math.max(560 / Math.max(n - 1, 3), right[i] + left[i + 1] + 56, (textWidth(stops[i].x) + textWidth(stops[i + 1].x)) / 2 + 40));
  const xs = [column + Math.max(36, textWidth(stops[0].x) / 2 + 10, left[0])];
  for (const gap of gaps) xs.push(xs[xs.length - 1] + gap);
  const width = Math.ceil(xs[n - 1] + Math.max(36, textWidth(stops[n - 1].x) / 2 + 10, right[n - 1]));

  // Levels: between two stops where the function is defined throughout, up one for "+" and down one for "-".
  const start: number[] = [], end: number[] = [];
  let run = [0], first = 0;
  for (let i = 1; i < n; i++) {
    run.push(run[run.length - 1] + (signs[i - 1] === "+" ? 1 : -1));
    if (stops[i].at !== "undefined" && i !== n - 1) continue;
    const low = Math.min(...run), high = Math.max(...run);
    run.forEach((level, j) => {
      const y = BOTTOM - ((level - low) / (high - low)) * (BOTTOM - TOP);
      if (j < run.length - 1) start[first + j] = y;
      if (j > 0) end[first + j] = y;
    });
    first = i;
    run = [0];
  }

  const values: Value[] = [];
  let bars = "";
  stops.forEach((s, i) => {
    if (s.at === "undefined") {
      bars += `M${xs[i] - 3} 60V${HEIGHT}M${xs[i] + 3} 60V${HEIGHT}`;
      values.push({ x: xs[i] - 10 - textWidth(s.y) / 2, y: end[i], text: shown(s.y) });
      values.push({ x: xs[i] + 10 + textWidth(s.y2 ?? "") / 2, y: start[i], text: shown(s.y2 ?? "") });
    } else values.push({ x: xs[i], y: i ? end[i] : start[i], text: shown(s.y) });
  });

  const arrows: Arrow[] = signs.map((_, i) => {
    const a = start[i], b = end[i + 1];
    return { from: [xs[i] + right[i], a + (b - a) * 0.12], to: [xs[i + 1] - left[i + 1], a + (b - a) * 0.88] };
  });

  return { width, column, xs, bars, values, arrows };
}

export function arrowPath({ from, to }: Arrow) {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const head = (d: number) => `${(to[0] - 11 * Math.cos(angle + d)).toFixed(1)} ${(to[1] - 11 * Math.sin(angle + d)).toFixed(1)}`;
  const end = `${to[0].toFixed(1)} ${to[1].toFixed(1)}`;
  return `M${from[0].toFixed(1)} ${from[1].toFixed(1)}L${end}M${head(0.45)}L${end}L${head(-0.45)}`;
}

export function describe(v: Variation) {
  const parts = v.signs.map((sign, i) => {
    const from = v.stops[i], to = v.stops[i + 1];
    return `trên khoảng (${shown(from.x)}; ${shown(to.x)}) hàm số ${sign === "+" ? "đồng biến" : "nghịch biến"}, giá trị đi từ ${shown(from.y2 ?? from.y)} đến ${shown(to.y)}`;
  });
  const gaps = v.stops.filter((s) => s.at === "undefined").map((s) => shown(s.x));
  return (`Bảng biến thiên của hàm số ${v.function}: ${parts.join("; ")}.`
    + (gaps.length ? ` Hàm số không xác định tại ${v.variable} = ${gaps.join(", ")}.` : "")).slice(0, 500);
}
