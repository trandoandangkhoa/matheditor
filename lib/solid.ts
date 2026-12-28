// The solid figures of design HinhKhongGian: model, projection, hidden lines, labels and the stored source.
// The source format is the allow-list of Content.Domain/DrawingSchema.cs.

export const SHAPES = ["pyramid4", "pyramid3", "prism3", "box", "cone", "cylinder", "sphere"] as const;
export type Shape = (typeof SHAPES)[number];
export type Show = "height" | "diagonals" | "shade";
export type Point = { id: string; name: string; a: string; b: string };
export type Link = { a: string; b: string; dash?: true };
export type Angle = { a: string; b: string; c: string; right?: true };
export type Solid = {
  shape: Shape; a: number; b: number; h: number; foot: "A" | "center"; turn: number; tilt: number;
  names: string[]; show: Show[]; points: Point[]; links: Link[]; angles: Angle[];
};

export const DEFAULT_NAMES: Record<Shape, string[]> = {
  pyramid4: ["S", "A", "B", "C", "D"], pyramid3: ["S", "A", "B", "C"], prism3: ["A", "B", "C", "A'", "B'", "C'"],
  box: ["A", "B", "C", "D", "A'", "B'", "C'", "D'"], cone: ["S", "O"], cylinder: ["O", "O'"], sphere: ["O"],
};
export const isRound = (shape: Shape) => shape === "cone" || shape === "cylinder" || shape === "sphere";
export const isPyramid = (shape: Shape) => shape === "pyramid4" || shape === "pyramid3";
export const hasB = (shape: Shape) => shape === "pyramid4" || shape === "box";

export const newSolid = (shape: Shape = "pyramid4"): Solid => ({
  shape, a: 4, b: 3, h: 4.5, foot: "A", turn: -62, tilt: 20, names: [...DEFAULT_NAMES[shape]],
  show: ["height", "diagonals", "shade"], points: [], links: [], angles: [],
});

/** A label the server takes: 1..20 characters, nothing that could be markup. */
export const isLabel = (value: unknown): value is string =>
  typeof value === "string" && value.length >= 1 && value.length <= 20 && !/[\p{Cc}<>&\\"`]/u.test(value);

export const wrapTurn = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

export const vertexRefs = (shape: Shape) => DEFAULT_NAMES[shape].map((_, i) => `v${i}`);

export function nameOf(solid: Solid, ref: string) {
  return ref.startsWith("v") ? solid.names[Number(ref.slice(1))] ?? "" : solid.points.find((p) => p.id === ref)?.name ?? "";
}

/** "S.ABCD" <-> the list of vertex names. */
export function formatNames(shape: Shape, names: string[]) {
  const head = isPyramid(shape) ? 1 : shape === "sphere" ? names.length : names.length / 2;
  return names.length > head ? `${names.slice(0, head).join("")}.${names.slice(head).join("")}` : names.join("");
}
export function parseNames(shape: Shape, text: string): string[] | null {
  const names = text.match(/\p{L}[0-9₀-₉]*['′]*/gu) ?? [];
  return names.length === DEFAULT_NAMES[shape].length && names.every(isLabel) ? names : null;
}

/** Drops what refers to something that is not there, in the order the server reads it. */
export function prune(solid: Solid): Solid {
  const known = new Set(vertexRefs(solid.shape));
  const has = (...refs: string[]) => refs.every((r) => known.has(r)) && new Set(refs).size === refs.length;
  const points = solid.points.filter((p) => {
    const ok = has(p.a, p.b);
    if (ok) known.add(p.id);
    return ok;
  });
  return { ...solid, points, links: solid.links.filter((l) => has(l.a, l.b)), angles: solid.angles.filter((t) => has(t.a, t.b, t.c)) };
}

export const removePoint = (solid: Solid, id: string) => prune({ ...solid, points: solid.points.filter((p) => p.id !== id) });

export function nextPointId(solid: Solid) {
  let n = 0;
  while (solid.points.some((p) => p.id === `p${n}`)) n++;
  return `p${n}`;
}

export function toSource(solid: Solid) {
  const { shape, a, b, h, foot, turn, tilt, names, show, points, links, angles } = solid;
  return {
    kind: "solid", v: 1, shape, a,
    ...(hasB(shape) ? { b } : {}), ...(shape !== "sphere" ? { h } : {}), ...(isPyramid(shape) ? { foot } : {}),
    turn, tilt, names, show,
    ...(points.length ? { points } : {}), ...(links.length ? { links } : {}), ...(angles.length ? { angles } : {}),
  };
}

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const only = (v: Raw, keys: string[]) => Object.keys(v).every((k) => keys.includes(k));
const within = (v: unknown, min: number, max: number): v is number => typeof v === "number" && v >= min && v <= max;

/** Null for anything the server would not have taken. */
export function parseSolid(source: unknown): Solid | null {
  if (!isObject(source) || source.kind !== "solid" || source.v !== 1 || !SHAPES.includes(source.shape as Shape)
    || !only(source, ["kind", "v", "shape", "a", "b", "h", "foot", "turn", "tilt", "names", "show", "points", "links", "angles"])) return null;
  const shape = source.shape as Shape;
  const size = (key: "b" | "h", used: boolean) => (used ? within(source[key], 0.5, 20) : source[key] === undefined);
  if (!within(source.a, 0.5, 20) || !within(source.turn, -180, 180) || !within(source.tilt, 0, 90)) return null;
  if (!size("b", hasB(shape)) || !size("h", shape !== "sphere")) return null;
  if (isPyramid(shape) ? source.foot !== "A" && source.foot !== "center" : source.foot !== undefined) return null;
  const { names, show } = source;
  if (!Array.isArray(names) || names.length !== DEFAULT_NAMES[shape].length || !names.every(isLabel)) return null;
  if (!Array.isArray(show) || new Set(show).size !== show.length || !show.every((s) => s === "height" || s === "diagonals" || s === "shade")) return null;

  const list = (value: unknown, max: number, keys: string[]): Raw[] | null =>
    value === undefined ? [] : Array.isArray(value) && value.length <= max && value.every((v) => isObject(v) && only(v, keys)) ? (value as Raw[]) : null;
  const points = list(source.points, 20, ["id", "name", "a", "b"]);
  const links = list(source.links, 30, ["a", "b", "dash"]);
  const angles = list(source.angles, 20, ["a", "b", "c", "right"]);
  if (!points || !links || !angles) return null;
  const ids = new Set<unknown>();
  for (const p of points) {
    if (typeof p.id !== "string" || !/^p[0-9]{1,2}$/.test(p.id) || ids.has(p.id) || !isLabel(p.name)) return null;
    ids.add(p.id);
  }
  if (links.some((l) => l.dash !== undefined && l.dash !== true) || angles.some((t) => t.right !== undefined && t.right !== true)) return null;

  const defaults = newSolid(shape);
  const solid: Solid = {
    shape, a: source.a, b: (source.b as number) ?? defaults.b, h: (source.h as number) ?? defaults.h,
    foot: (source.foot as Solid["foot"]) ?? defaults.foot, turn: source.turn, tilt: source.tilt,
    names: [...names], show: [...show] as Show[], points: points as Point[], links: links as Link[], angles: angles as Angle[],
  };
  const clean = prune(solid);
  return clean.points.length === points.length && clean.links.length === links.length && clean.angles.length === angles.length ? solid : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Geometry

export type V3 = [number, number, number];
export type V2 = [number, number];
const sub = (p: V3, q: V3): V3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const add = (p: V3, q: V3, s = 1): V3 => [p[0] + q[0] * s, p[1] + q[1] * s, p[2] + q[2] * s];
const dot = (p: V3, q: V3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const mid = (p: V3, q: V3): V3 => add(p, sub(q, p), 0.5);
const unit = (p: V3): V3 => { const d = Math.hypot(...p) || 1; return [p[0] / d, p[1] / d, p[2] / d]; };

export type Face = { at: V3; normal: V3; refs: number[] };

/** The vertices (in `names` order) and, for a polyhedron, its faces with outward unit normals. */
export function model(solid: Solid): { vertices: V3[]; faces: Face[] } {
  const { shape, a, b, h, foot } = solid;
  const x = a / 2, y = b / 2;
  const lift = (p: V2, z: number): V3 => [p[0], p[1], z];
  let vertices: V3[];
  let faces: number[][] = [];
  const rectangle: V2[] = [[-x, -y], [x, -y], [x, y], [-x, y]];
  const r = a / Math.sqrt(3);
  const triangle: V2[] = [[-x, -r / 2], [x, -r / 2], [0, r]];
  if (shape === "pyramid4") {
    vertices = [foot === "A" ? [-x, -y, h] : [0, 0, h], ...rectangle.map((p) => lift(p, 0))];
    faces = [[4, 3, 2, 1], [0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1]];
  } else if (shape === "pyramid3") {
    vertices = [foot === "A" ? lift(triangle[0], h) : [0, 0, h], ...triangle.map((p) => lift(p, 0))];
    faces = [[3, 2, 1], [0, 1, 2], [0, 2, 3], [0, 3, 1]];
  } else if (shape === "prism3") {
    vertices = [...triangle.map((p) => lift(p, h)), ...triangle.map((p) => lift(p, 0))];
    faces = [[0, 1, 2], [5, 4, 3], [0, 3, 4, 1], [1, 4, 5, 2], [2, 5, 3, 0]];
  } else if (shape === "box") {
    vertices = [...rectangle.map((p) => lift(p, h)), ...rectangle.map((p) => lift(p, 0))];
    faces = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  } else {
    vertices = shape === "sphere" ? [[0, 0, 0]] : [[0, 0, h], [0, 0, 0]];
  }
  const centre = vertices.reduce((s, v) => add(s, v, 1 / vertices.length), [0, 0, 0] as V3);
  return {
    vertices,
    faces: faces.map((refs) => {
      const at = vertices[refs[0]];
      let normal = unit(cross(sub(vertices[refs[1]], at), sub(vertices[refs[2]], at)));
      if (dot(normal, sub(at, centre)) < 0) normal = [-normal[0], -normal[1], -normal[2]];
      return { at, normal, refs };
    }),
  };
}

/** Unit vector from the solid towards the viewer. */
export function viewer(turn: number, tilt: number): V3 {
  const t = (turn * Math.PI) / 180, e = (tilt * Math.PI) / 180;
  return [Math.cos(e) * Math.cos(t), Math.cos(e) * Math.sin(t), Math.sin(e)];
}

/**
 * The one rule for edges, diagonals and links of a convex polyhedron: a segment between two of its points is seen only
 * if a face it lies on faces the viewer. One through the inside lies on no face, so it is hidden.
 */
export function isHidden(p: V3, q: V3, faces: Face[], towards: V3) {
  const m = mid(p, q);
  return !faces.some((f) => Math.abs(dot(f.normal, sub(m, f.at))) < 1e-6 && dot(f.normal, towards) > 1e-9);
}

export function positions(solid: Solid): Map<string, V3> {
  const at = new Map<string, V3>(model(solid).vertices.map((v, i) => [`v${i}`, v]));
  for (const p of solid.points) {
    const a = at.get(p.a), b = at.get(p.b);
    if (a && b) at.set(p.id, mid(a, b));
  }
  return at;
}

/** An angle needs three points that are not on one line. */
export function isAngle(solid: Solid, a: string, b: string, c: string) {
  const at = positions(solid);
  const p = at.get(a), q = at.get(b), r = at.get(c);
  return !!p && !!q && !!r && Math.hypot(...cross(unit(sub(p, q)), unit(sub(r, q)))) > 1e-6
    && Math.hypot(...sub(p, q)) > 1e-9 && Math.hypot(...sub(r, q)) > 1e-9;
}

// ---------------------------------------------------------------------------------------------------------------------
// The picture

export const WIDTH = 480, HEIGHT = 400, FONT = 20;
const CX = WIDTH / 2, CY = HEIGHT / 2;

export type Segment = { a: string; b: string; kind: "edge" | "extra"; hidden: boolean; p: V2; q: V2 };
export type Label = { x: number; y: number; width: number; text: string };
export type Scene = {
  fill: string; solid: string; dashed: string; extra: string; extraDashed: string; marks: string;
  dots: V2[]; labels: Label[]; segments: Segment[]; points: { ref: string; name: string; at: V2 }[];
};

const f = (n: number) => n.toFixed(1);
const xy = (p: V2) => `${f(p[0])} ${f(p[1])}`;
const line = (p: V2, q: V2) => `M${xy(p)}L${xy(q)}`;

export function scene(solid: Solid): Scene {
  const { shape, a, show } = solid;
  const round = isRound(shape);
  const H = shape === "sphere" ? 0 : solid.h;
  const towards = viewer(solid.turn, solid.tilt);
  const t = (solid.turn * Math.PI) / 180, e = (solid.tilt * Math.PI) / 180;
  const sT = Math.sin(t), cT = Math.cos(t), sE = Math.sin(e), cE = Math.cos(e);
  const flat = (p: V3): V2 => [-sT * p[0] + cT * p[1], cE * (p[2] - H / 2) - sE * (cT * p[0] + sT * p[1])];
  const { vertices, faces } = model(solid);
  const reach = round
    ? Math.max(a / 2 / 180, ((H / 2) * cE + (a / 2) * (shape === "sphere" ? 1 : sE)) / 155)
    : Math.max(...vertices.map((v) => Math.max(Math.abs(flat(v)[0]) / 190, Math.abs(flat(v)[1]) / 155)));
  const K = 1 / reach;
  const screen = (p: V3): V2 => { const q = flat(p); return [CX + K * q[0], CY - K * q[1]]; };

  const at = positions(solid);
  const on = (ref: string) => screen(at.get(ref)!);
  const out: Scene = { fill: "", solid: "", dashed: "", extra: "", extraDashed: "", marks: "", dots: [], labels: [], segments: [], points: [] };
  const segment = (from: string, to: string, p: V3, q: V3, kind: Segment["kind"], hidden: boolean) => {
    const s: Segment = { a: from, b: to, kind, hidden, p: screen(p), q: screen(q) };
    out.segments.push(s);
    const key = kind === "edge" ? (hidden ? "dashed" : "solid") : hidden ? "extraDashed" : "extra";
    out[key] += line(s.p, s.q);
  };
  const extra = (from: string, to: string, p: V3, q: V3, dash = false) =>
    segment(from, to, p, q, "extra", dash || round || isHidden(p, q, faces, towards));
  const extras: { name: string; at: V3 }[] = []; // points the shape itself names: the foot of a height, a centre

  if (!round) {
    const edges = new Set<string>();
    for (const face of faces) {
      face.refs.forEach((i, n) => {
        const j = face.refs[(n + 1) % face.refs.length];
        const key = `${Math.min(i, j)},${Math.max(i, j)}`;
        if (edges.has(key)) return;
        edges.add(key);
        segment(`v${Math.min(i, j)}`, `v${Math.max(i, j)}`, vertices[i], vertices[j], "edge", isHidden(vertices[i], vertices[j], faces, towards));
      });
      if (show.includes("shade") && dot(face.normal, towards) > 1e-9) out.fill += `M${face.refs.map((i) => xy(screen(vertices[i]))).join("L")}Z`;
    }
    const centre: V3 = [0, 0, 0];
    const foot = isPyramid(shape) && solid.foot === "center" && show.includes("height");
    if (foot) extra("v0", "foot", vertices[0], centre);
    if (show.includes("diagonals")) {
      if (shape === "pyramid4") { extra("v1", "v3", vertices[1], vertices[3]); extra("v2", "v4", vertices[2], vertices[4]); }
      if (shape === "pyramid3") extra("v1", "median", vertices[1], mid(vertices[2], vertices[3]));
      if (shape === "box") extra("v0", "v6", vertices[0], vertices[6]);
    }
    if (foot || (shape === "pyramid4" && show.includes("diagonals"))) extras.push({ name: shape === "pyramid4" ? "O" : "G", at: centre });
  } else {
    const r = (K * a) / 2, ry = r * sE;
    const top = screen([0, 0, H]), bot = screen([0, 0, 0]);
    const arc = (x0: number, y0: number, x1: number, y1: number, large: number, sweep: number) =>
      `M${f(x0)} ${f(y0)}A${f(r)} ${f(ry)} 0 ${large} ${sweep} ${f(x1)} ${f(y1)}`;
    const front = (y: number) => arc(CX - r, y, CX + r, y, 0, 0);
    const back = (y: number) => arc(CX - r, y, CX + r, y, 0, 1);
    if (shape === "sphere") {
      const circle = `M${f(CX - r)} ${CY}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
      out.solid = circle + front(CY);
      out.dashed = back(CY);
      if (show.includes("shade")) out.fill = `${circle}Z`;
      if (show.includes("height")) out.extraDashed = line([CX, CY], [CX + r, CY]);
      out.dots.push([CX, CY]);
    } else if (shape === "cylinder") {
      out.solid = back(top[1]) + front(top[1]) + front(bot[1])
        + line([CX - r, top[1]], [CX - r, bot[1]]) + line([CX + r, top[1]], [CX + r, bot[1]]);
      out.dashed = back(bot[1]);
      if (show.includes("shade")) out.fill = `${back(top[1])}L${f(CX + r)} ${f(bot[1])}${arc(CX + r, bot[1], CX - r, bot[1], 0, 1).replace("M", "L")}Z`;
      if (show.includes("height")) out.extraDashed = line(top, bot);
      out.dots.push(top, bot);
    } else {
      const height = bot[1] - top[1];
      // Looking down far enough that the apex falls inside the base: the whole rim is seen and there is no outline side.
      if (height <= ry + 0.5) {
        out.solid = back(bot[1]) + front(bot[1]);
        if (show.includes("shade")) out.fill = `${back(bot[1])}${front(bot[1])}`;
      } else {
        const ty = (ry * ry) / height, tx = r * Math.sqrt(1 - (ry / height) ** 2);
        const l: V2 = [CX - tx, bot[1] - ty], g: V2 = [CX + tx, bot[1] - ty];
        out.solid = arc(l[0], l[1], g[0], g[1], 1, 0) + line(top, l) + line(top, g);
        out.dashed = arc(l[0], l[1], g[0], g[1], 0, 1);
        if (show.includes("shade")) out.fill = `${arc(l[0], l[1], g[0], g[1], 1, 0)}L${xy(top)}Z`;
      }
      if (show.includes("height")) out.extraDashed = line(top, bot) + line(bot, [CX + r, bot[1]]);
      out.dots.push(bot);
    }
  }

  for (const link of solid.links) extra(link.a, link.b, at.get(link.a)!, at.get(link.b)!, link.dash);

  for (const angle of solid.angles) {
    if (!isAngle(solid, angle.a, angle.b, angle.c)) continue;
    const b = at.get(angle.b)!, p = sub(at.get(angle.a)!, b), q = sub(at.get(angle.c)!, b);
    const u = unit(p), w = unit(q);
    const size = Math.min((angle.right ? 14 : 22) / K, 0.4 * Math.hypot(...p), 0.4 * Math.hypot(...q));
    const steps = angle.right
      ? [add(b, u, size), add(add(b, u, size), w, size), add(b, w, size)]
      : Array.from({ length: 13 }, (_, i) => add(b, unit(add(add([0, 0, 0], u, 1 - i / 12), w, i / 12)), size));
    out.marks += `M${steps.map((s) => xy(screen(s))).join("L")}`;
  }

  out.points = [...at.keys()].map((ref) => ({ ref, name: nameOf(solid, ref), at: on(ref) }));
  for (const p of solid.points) out.dots.push(on(p.id));
  for (const p of extras) out.dots.push(screen(p.at));

  // Labels go into the widest gap between the lines that leave the point.
  const place = (p: V2, text: string, towardsPoints: V2[], preferred?: number) => {
    const angles = towardsPoints.filter((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 1)
      .map((q) => Math.atan2(q[1] - p[1], q[0] - p[0])).sort((m, n) => m - n);
    const away = Math.atan2(p[1] - CY, p[0] - CX);
    const width = Math.max(14, text.length * 12);
    const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
    const spot = (direction: number): V2 => {
      const cos = Math.cos(direction);
      return [clamp(p[0] + cos * (16 + (width / 2 - 7) * Math.abs(cos)), width / 2 + 2, WIDTH - width / 2 - 2), p[1] + 18 * Math.sin(direction) + 7];
    };
    // Does a drawn line run through the letters there?
    const crossed = ([x, y]: V2) => out.segments.some((s) => Array.from({ length: 101 }, (_, i) => i / 100).some((i) =>
      Math.abs(s.p[0] + (s.q[0] - s.p[0]) * i - x) < width / 2 - 2 && Math.abs(s.p[1] + (s.q[1] - s.p[1]) * i - (y - 7)) < 7));
    // The widest gap whose label is clear of other lines; equal gaps: the side away from the middle of the picture.
    const gaps = angles.map((from, n) => {
      const gap = (n + 1 < angles.length ? angles[n + 1] : angles[0] + 2 * Math.PI) - from;
      return { middle: from + gap / 2, score: gap + 0.01 * Math.cos(from + gap / 2 - away), gap };
    }).sort((m, n) => n.score - m.score);
    const direction = preferred !== undefined && !angles.length ? preferred
      : (gaps.find((g) => g.gap > 0.6 && !crossed(spot(g.middle))) ?? gaps[0])?.middle ?? away;
    const [x, bottom] = spot(direction);
    const low = 18, high = HEIGHT - 6;
    let y = clamp(bottom, low, high);
    const taken = () => out.labels.some((o) => Math.abs(o.x - x) < (o.width + width) / 2 && Math.abs(o.y - y) < FONT - 2);
    const step = y > CY ? FONT : -FONT;
    const start = y;
    for (let i = 1; taken() && i < 20; i++) {
      // Down or up first as the point sits, the other way once the edge of the picture is reached.
      y = start + step * i;
      if (y < low || y > high) y = start - step * i;
      y = clamp(y, low, high);
    }
    out.labels.push({ x, y, width, text });
  };

  // What leaves a point: the ends of every drawn segment through it, including a segment it is in the middle of.
  const lines = (p: V2) => out.segments.flatMap((s) => {
    const dx = s.q[0] - s.p[0], dy = s.q[1] - s.p[1];
    const length = Math.hypot(dx, dy);
    if (length < 1) return [];
    const along = ((p[0] - s.p[0]) * dx + (p[1] - s.p[1]) * dy) / length;
    const off = Math.abs((p[0] - s.p[0]) * dy - (p[1] - s.p[1]) * dx) / length;
    return off < 0.5 && along > -0.5 && along < length + 0.5 ? [s.p, s.q] : [];
  });
  const RIGHT = 0, DOWN = Math.PI / 2, UP = -Math.PI / 2; // for a point with no lines of its own
  for (const point of out.points) {
    if (round) {
      const fixed = point.ref === "v0" ? (shape === "cone" ? UP : shape === "sphere" ? DOWN : RIGHT) : point.ref === "v1" && shape === "cone" ? DOWN : RIGHT;
      place(point.at, point.name, [], fixed);
    } else place(point.at, point.name, lines(point.at), DOWN);
  }
  for (const p of extras) place(screen(p.at), p.name, lines(screen(p.at)), DOWN);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------

/** The sentence for blind students that follows the figure until the teacher writes one. */
export function describe(solid: Solid) {
  const { shape, names } = solid;
  const written = formatNames(shape, names);
  const say = {
    pyramid4: `Hình chóp ${written} có đáy là hình chữ nhật`,
    pyramid3: `Hình chóp ${written} có đáy là tam giác đều`,
    prism3: `Lăng trụ đứng ${written}`,
    box: `Hình hộp chữ nhật ${written}`,
    cone: `Hình nón đỉnh ${names[0]}, tâm đáy ${names[1]}`,
    cylinder: `Hình trụ có trục ${names[0]}${names[1]}`,
    sphere: `Mặt cầu tâm ${names[0]}`,
  }[shape] + (isPyramid(shape) && solid.foot === "A" ? `, ${names[0]}${names[1]} vuông góc với đáy.` : ".");
  const n = (ref: string) => nameOf(solid, ref);
  return [
    say,
    ...solid.points.map((p) => `${p.name} là trung điểm của ${n(p.a)}${n(p.b)}.`),
    ...(solid.links.length ? [`Có đoạn thẳng ${solid.links.map((l) => n(l.a) + n(l.b)).join(", ")}.`] : []),
    ...solid.angles.map((t) => `Góc ${n(t.a)}${n(t.b)}${n(t.c)} ${t.right ? "được đánh dấu vuông" : "được đánh dấu"}.`),
  ].join(" ").slice(0, 500);
}
