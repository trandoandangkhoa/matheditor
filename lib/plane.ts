// A plane figure or graph. The editor's state is the stored source itself (server allow-list: DrawingSchema.cs).
// Plain .ts without "@/" imports so node:test can load it.
import { compile, type Fn } from "./expression.ts";

export const COLOURS = { black: "#1a1f29", blue: "#2457c5", red: "#b42318", green: "#1d7a3a", gray: "#55606f" } as const;
export type Colour = keyof typeof COLOURS;

type Common = { id: string; label?: string; hidden?: true; dash?: true; color?: Colour };
export type PlaneObject = Common & (
  | { kind: "point"; x: number; y: number }
  | { kind: "segment" | "line"; a: string; b: string }
  | { kind: "polygon"; points: string[]; fill?: true }
  | { kind: "circle"; center: string; through?: string; radius?: number }
  | { kind: "angle"; a: string; b: string; c: string; show_value?: true }
  | { kind: "graph"; expr: string; from?: number; to?: number }
  | { kind: "vline"; x: number }
  | { kind: "text"; x: number; y: number; text: string }
);
export type PlanePoint = Extract<PlaneObject, { kind: "point" }>;
/** xmin, ymax, xmax, ymin */
export type View = [number, number, number, number];
export type Plane = { kind: "plane"; v: 1; view: View; grid: boolean; axes: boolean; objects: PlaneObject[] };

export const MAX_OBJECTS = 100;
export const MAX_SOURCE = 20_000;

export const newPlane = (): Plane => ({ kind: "plane", v: 1, view: [-8, 6, 8, -6], grid: true, axes: true, objects: [] });

/** What a label or text may hold. */
export const cleanText = (text: string, max = 20) => text.replace(/[\u0000-\u001f\u007f-\u009f<>&\\"`]/g, "").slice(0, max);
const isText = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && cleanText(v, max) === v;
const isNumber = (v: unknown) => typeof v === "number" && Math.abs(v) <= 1_000_000;

const OWN: Record<PlaneObject["kind"], string[]> = {
  point: ["x", "y"], segment: ["a", "b"], line: ["a", "b"], polygon: ["points", "fill"], circle: ["center", "through", "radius"],
  angle: ["a", "b", "c", "show_value"], graph: ["expr", "from", "to"], vline: ["x"], text: ["x", "y", "text"],
};

/** The ids of the points an object is built from. */
export const references = (o: PlaneObject): string[] =>
  o.kind === "segment" || o.kind === "line" ? [o.a, o.b]
  : o.kind === "polygon" ? o.points
  : o.kind === "circle" ? [o.center, ...(o.through !== undefined ? [o.through] : [])]
  : o.kind === "angle" ? [o.a, o.b, o.c]
  : [];

/** The stored source as it is, or null when this editor or the server would not take it. */
export function parsePlane(source: unknown): Plane | null {
  try {
    const s = source as Plane;
    if (Object.keys(s).some((k) => !["kind", "v", "view", "grid", "axes", "objects"].includes(k))) return null;
    if (s.kind !== "plane" || s.v !== 1 || typeof s.grid !== "boolean" || typeof s.axes !== "boolean") return null;
    const [x0, y1, x1, y0] = s.view;
    if (s.view.length !== 4 || !s.view.every(isNumber) || x0 >= x1 || y0 >= y1) return null;
    if (s.objects.length > MAX_OBJECTS || JSON.stringify(s).length > MAX_SOURCE) return null;
    const ids = new Set<string>();
    const points = new Set<string>();
    for (const o of s.objects) {
      const own = Object.hasOwn(OWN, o.kind) ? OWN[o.kind] : null;
      if (!own || Object.keys(o).some((k) => !["id", "kind", "label", "hidden", "dash", "color", ...own].includes(k))) return null;
      if (!/^[A-Za-z][A-Za-z0-9_]{0,15}$/.test(o.id) || ids.has(o.id)) return null;
      ids.add(o.id);
      if (o.label !== undefined && !isText(o.label, 20)) return null;
      if (o.color !== undefined && !Object.hasOwn(COLOURS, o.color)) return null;
      const flags = [o.hidden, o.dash, (o as { fill?: unknown }).fill, (o as { show_value?: unknown }).show_value];
      if (flags.some((f) => f !== undefined && f !== true)) return null;
      const used = references(o);
      if (used.some((id) => !points.has(id)) || new Set(used).size !== used.length) return null;
      if (o.kind === "polygon" && (used.length < 3 || used.length > 20)) return null;
      if (o.kind === "circle" && (o.through === undefined ? !(isNumber(o.radius) && o.radius! > 0) : o.radius !== undefined)) return null;
      if ((o.kind === "point" || o.kind === "text") && !(isNumber(o.x) && isNumber(o.y))) return null;
      if (o.kind === "vline" && !isNumber(o.x)) return null;
      if (o.kind === "text" && !isText(o.text, 100)) return null;
      if (o.kind === "graph") {
        if (!compile(o.expr)) return null;
        if ([o.from, o.to].some((v) => v !== undefined && !isNumber(v))) return null;
        if (o.from !== undefined && o.to !== undefined && o.from >= o.to) return null;
      }
      if (o.kind === "point") points.add(o.id);
    }
    return s;
  } catch {
    return null;
  }
}

export function nextId(objects: PlaneObject[]) {
  const used = new Set(objects.map((o) => o.id));
  let n = 1;
  while (used.has(`o${n}`)) n++;
  return `o${n}`;
}

/** The next free capital letter for a new point. */
export function nextName(objects: PlaneObject[]) {
  const used = new Set(objects.map((o) => o.label));
  return [..."ABCDEFGHIJKLMNPQRSTUVWXYZ"].find((c) => !used.has(c));
}

/** Without the object and whatever is built on it. */
export const removeObject = (objects: PlaneObject[], id: string) => objects.filter((o) => o.id !== id && !references(o).includes(id));

const normalise = (text: string) => text.trim().replace(/−/g, "-").replace(/(\d),(\d)/g, "$1.$2");

/** A typed number: "2", "-1,5", "1/2", "sqrt(2)". Null when it is not one. */
export function toNumber(text: string): number | null {
  const f = compile(normalise(text));
  if (!f) return null;
  const value = f(Number.NaN); // Anything with x in it comes out as NaN.
  return Number.isFinite(value) && Math.abs(value) <= 1_000_000 ? Math.round(value * 1e6) / 1e6 : null;
}

export type Typed = { kind: "graph"; expr: string } | { kind: "vline"; x: number } | { kind: "point"; x: number; y: number; label?: string };

/** The input box: "y = x^2 - 3x + 2", "x = -1", "I(-1; 2)". */
export function parseInput(input: string): Typed | null {
  const text = normalise(input);
  const point = /^([^()=;]{0,20}?)\s*=?\s*\(([^;]+);([^;]+)\)$/.exec(text);
  if (point) {
    const x = toNumber(point[2]);
    const y = toNumber(point[3]);
    const label = cleanText(point[1].trim());
    return x === null || y === null ? null : { kind: "point", x, y, ...(label ? { label } : {}) };
  }
  const vertical = /^x\s*=(.*)$/.exec(text);
  if (vertical) {
    const x = toNumber(vertical[1]);
    return x === null ? null : { kind: "vline", x };
  }
  const expr = text.replace(/^(y|[a-z]\s*\(\s*x\s*\))\s*=/, "").trim();
  return compile(expr) ? { kind: "graph", expr } : null;
}

/**
 * Where a point's name goes, as a unit direction: away from the sides that meet there, so that it does not sit on
 * them or in their angle. Up and to the right where they give no direction.
 */
export function labelSide(objects: PlaneObject[], point: PlanePoint): [number, number] {
  const points = new Map(objects.filter((o) => o.kind === "point").map((o) => [o.id, o]));
  const neighbours = new Set(objects.flatMap((o) => {
    if (o.kind === "circle" || !references(o).includes(point.id)) return [];
    const ids = references(o);
    const i = ids.indexOf(point.id);
    if (o.kind === "polygon") return [ids[(i + 1) % ids.length], ids[(i + ids.length - 1) % ids.length]];
    if (o.kind === "angle") return point.id === o.b ? [o.a, o.c] : [o.b];
    return [ids[1 - i]];
  }));
  let dx = 0;
  let dy = 0;
  for (const id of neighbours) {
    const other = points.get(id)!;
    const length = Math.hypot(other.x - point.x, other.y - point.y);
    if (length) {
      dx -= (other.x - point.x) / length;
      dy -= (other.y - point.y) / length;
    }
  }
  const length = Math.hypot(dx, dy);
  return length > 0.3 ? [dx / length, dy / length] : [Math.SQRT1_2, Math.SQRT1_2];
}

/** 1, 2 or 5 times a power of ten, so that lines `px` pixels apart or a little more show `span` units. */
export function tickStep(span: number, width: number, px = 25) {
  const raw = (span * px) / width;
  const unit = 10 ** Math.floor(Math.log10(raw));
  return unit * ([1, 2, 5].find((m) => m * unit >= raw) ?? 10);
}

/**
 * The points of a graph between x0 and x1. NaN marks a break: outside the domain, and at a pole or jump, where no
 * line may join the two sides.
 */
export function sample(f: Fn, x0: number, x1: number, ymin: number, ymax: number, n = 600): [number[], number[]] {
  const xs: number[] = [];
  const ys: number[] = [];
  const height = ymax - ymin;
  // Far enough outside to leave the picture, near enough for the renderer.
  const push = (x: number, y: number) => {
    xs.push(x);
    ys.push(Number.isFinite(y) ? Math.max(ymin - height, Math.min(ymax + height, y)) : Number.NaN);
  };
  let px = x0;
  let py = f(x0);
  push(px, py);
  for (let i = 1; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const y = f(x);
    // Between two samples that are far apart or half outside the domain, close in on where it happens.
    if (Number.isFinite(py) !== Number.isFinite(y) || Math.abs(y - py) > height / 20) {
      let a = px, b = x, ya = py, yb = y;
      for (let k = 0; k < 40; k++) {
        const m = (a + b) / 2;
        const ym = f(m);
        const left = Number.isFinite(ya) !== Number.isFinite(yb)
          ? Number.isFinite(ym) !== Number.isFinite(ya)
          : Math.abs(ym - ya) > Math.abs(yb - ym);
        if (left) { b = m; yb = ym; } else { a = m; ya = ym; }
      }
      // Still apart when the two sides are all but the same x: not one line. A steep but whole curve closes up.
      if (!(Math.abs(yb - ya) < height / 100)) {
        push(a, ya);
        push(a, Number.NaN);
        push(b, yb);
      }
    }
    push(x, y);
    px = x;
    py = y;
  }
  return [xs, ys];
}
