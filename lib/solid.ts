// The solid figures of design HinhKhongGian: model, projection, hidden lines, labels and the stored source.

export const SHAPES = ["pyramid4", "pyramid3", "prism3", "box", "cone", "cylinder", "sphere"] as const;
export type Shape = (typeof SHAPES)[number];
export const TRIANGLES = ["equal", "rightA", "rightB", "iso", "scalene"] as const;
export const QUADS = ["rect", "square", "rhombus", "parallelogram", "trapAB", "trapAD", "trapIso"] as const;
export type Base = (typeof TRIANGLES)[number] | (typeof QUADS)[number];
/** Where the height meets the base: a vertex, a centre, or the point H of line ab with AH = k AB (vectors). */
export type Foot = "A" | "B" | "C" | "D" | "center" | "circum" | "incenter" | { a: string; b: string; k: number };
export type Show = "height" | "diagonals" | "shade" | "right" | "construct";
/** The midpoint of ab, or the point at ratio k from a to b, or the foot of the perpendicular from `from` to line ab. */
export type Point = { id: string; name: string; a: string; b: string; k?: number; from?: string };
export type Link = { a: string; b: string; dash?: true };
export type Angle = { a: string; b: string; c: string; right?: true };
export type Solid = {
  shape: Shape; base: Base; a: number; b: number; c: number; angle: number; h: number;
  /** For a prism: leaning, with ABC below and A' above the foot. Upright prisms have no foot. */
  lean: boolean; foot: Foot; footName?: string; turn: number; tilt: number;
  names: string[]; show: Show[]; points: Point[]; links: Link[]; angles: Angle[];
};

export const DEFAULT_NAMES: Record<Shape, string[]> = {
  pyramid4: ["S", "A", "B", "C", "D"], pyramid3: ["S", "A", "B", "C"], prism3: ["A", "B", "C", "A'", "B'", "C'"],
  box: ["A", "B", "C", "D", "A'", "B'", "C'", "D'"], cone: ["S", "O"], cylinder: ["O", "O'"], sphere: ["O"],
};
export const isRound = (shape: Shape) => shape === "cone" || shape === "cylinder" || shape === "sphere";
export const isPyramid = (shape: Shape) => shape === "pyramid4" || shape === "pyramid3";
export const isPrism = (shape: Shape) => shape === "prism3" || shape === "box";
export const basesOf = (shape: Shape): readonly Base[] => (isRound(shape) ? [] : shape === "pyramid3" || shape === "prism3" ? TRIANGLES : QUADS);
const SHOWS: Show[] = ["height", "diagonals", "shade", "right", "construct"];

/** The numbers a base is drawn from, besides `a`. */
const BASE_SIZES: Record<Base, ("b" | "c" | "angle")[]> = {
  equal: [], rightA: ["b"], rightB: ["b"], iso: ["angle"], scalene: ["b", "angle"],
  rect: ["b"], square: [], rhombus: ["angle"], parallelogram: ["b", "angle"], trapAB: ["b", "c"], trapAD: ["b", "c"], trapIso: ["b", "c"],
};
export const uses = (solid: Pick<Solid, "shape" | "base">, key: "b" | "c" | "angle") => !isRound(solid.shape) && BASE_SIZES[solid.base].includes(key);

/** The side from which a base looks as it does in textbooks: A on the left, C on the right, B in front. */
export const usualTurn = (base: Base) =>
  ({ equal: -20, rightA: -40, rightB: -118, iso: -40, scalene: -40, trapIso: -78 } as Partial<Record<Base, number>>)[base] ?? -62;

export const newSolid = (shape: Shape = "pyramid4"): Solid => ({
  shape, base: shape === "pyramid3" || shape === "prism3" ? "equal" : "rect", a: 4, b: 3, c: 2, angle: 60, h: 4.5, lean: false, foot: "A",
  turn: -62, tilt: 20, names: [...DEFAULT_NAMES[shape]],
  show: ["height", "diagonals", "shade", "right", "construct"], points: [], links: [], angles: [],
});

/** The refs of the base the height stands on, in the order A, B, C(, D), and of the point above its foot. */
export function baseRefs(shape: Shape): string[] {
  return { pyramid4: ["v1", "v2", "v3", "v4"], pyramid3: ["v1", "v2", "v3"], prism3: ["v0", "v1", "v2"], box: ["v0", "v1", "v2", "v3"], cone: [], cylinder: [], sphere: [] }[shape];
}
export const topRef = (shape: Shape) => (shape === "prism3" ? "v3" : shape === "box" ? "v4" : "v0");
export const hasHeight = (solid: Solid) => isPyramid(solid.shape) || (isPrism(solid.shape) && solid.lean);
const vertexFoot = (foot: Foot) => (typeof foot === "string" && foot.length === 1 ? "ABCD".indexOf(foot) : -1);
/** Is the foot a point of its own ("foot"), not one of the vertices? */
export const ownFoot = (solid: Solid) => hasHeight(solid) && vertexFoot(solid.foot) < 0;
export const footName = (solid: Solid) =>
  solid.footName ?? (solid.foot === "center" ? (baseRefs(solid.shape).length === 4 ? "O" : "G") : solid.foot === "circum" ? "O" : solid.foot === "incenter" ? "I" : "H");

/** Points that lie in the base whatever the height is: what a foot may be placed between. */
export function basePointRefs(solid: Solid): string[] {
  const known = new Set(baseRefs(solid.shape));
  for (const p of solid.points) if (known.has(p.a) && known.has(p.b) && (p.from === undefined || known.has(p.from))) known.add(p.id);
  return [...known];
}

export function footFits(solid: Solid) {
  const { foot, shape } = solid;
  if (typeof foot === "object") return foot.a !== foot.b && [foot.a, foot.b].every((r) => basePointRefs(solid).includes(r));
  const vertex = vertexFoot(foot);
  if (vertex >= 0) return vertex < baseRefs(shape).length && !(vertex === 0 && isPrism(shape));
  return foot === "center" || baseRefs(shape).length === 3;
}

/** A label the server takes: 1..20 characters, nothing that could be markup. */
export const isLabel = (value: unknown): value is string =>
  typeof value === "string" && value.length >= 1 && value.length <= 20 && !/[\p{Cc}<>&\\"`]/u.test(value);

export const wrapTurn = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

export const vertexRefs = (shape: Shape) => DEFAULT_NAMES[shape].map((_, i) => `v${i}`);

export function nameOf(solid: Solid, ref: string) {
  if (ref === "foot") return footName(solid);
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
export function prune(given: Solid): Solid {
  let solid = given;
  if (!isRound(solid.shape) && !basesOf(solid.shape).includes(solid.base)) solid = { ...solid, base: basesOf(solid.shape)[0] };
  if (hasHeight(solid) && !footFits(solid)) solid = { ...solid, foot: "center", footName: undefined };
  const known = new Set(vertexRefs(solid.shape));
  if (ownFoot(solid)) known.add("foot");
  const has = (...refs: string[]) => refs.every((r) => known.has(r)) && new Set(refs).size === refs.length;
  const points = solid.points.filter((p) => {
    const ok = has(p.a, p.b) && (p.from === undefined || has(p.a, p.b, p.from));
    if (ok) known.add(p.id);
    return ok;
  });
  return { ...solid, points, links: solid.links.filter((l) => has(l.a, l.b)), angles: solid.angles.filter((t) => has(t.a, t.b, t.c)) };
}

/** The same drawing as another solid: what the new one cannot have falls back to its simplest form. */
export function withShape(solid: Solid, shape: Shape, names: string[]): Solid {
  const kept = basesOf(shape).includes(solid.base);
  const base = kept || isRound(shape) ? solid.base : basesOf(shape)[0];
  const foot = typeof solid.foot === "string" ? solid.foot : "center";
  return prune({ ...solid, shape, names, base, foot, footName: undefined, lean: false, turn: kept || isRound(shape) ? solid.turn : usualTurn(base) });
}

export const removePoint = (solid: Solid, id: string) => prune({ ...solid, points: solid.points.filter((p) => p.id !== id) });

export function nextPointId(solid: Solid) {
  let n = 0;
  while (solid.points.some((p) => p.id === `p${n}`)) n++;
  return `p${n}`;
}

export function toSource(solid: Solid) {
  const { shape, base, a, b, c, angle, h, foot, turn, tilt, names, show, points, links, angles } = solid;
  const plain = isRound(shape) || base === basesOf(shape)[0];
  return {
    kind: "solid", v: 1, shape, ...(plain ? {} : { base }), a,
    ...(uses(solid, "b") ? { b } : {}), ...(uses(solid, "c") ? { c } : {}), ...(uses(solid, "angle") ? { angle } : {}),
    ...(shape !== "sphere" ? { h } : {}), ...(hasHeight(solid) ? { foot } : {}), ...(ownFoot(solid) && solid.footName ? { footName: solid.footName } : {}),
    turn, tilt, names, show,
    ...(points.length ? { points } : {}), ...(links.length ? { links } : {}), ...(angles.length ? { angles } : {}),
  };
}

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const only = (v: Raw, keys: string[]) => Object.keys(v).every((k) => keys.includes(k));
const within = (v: unknown, min: number, max: number): v is number => typeof v === "number" && v >= min && v <= max;

const isRatio = (v: unknown) => within(v, -2, 3);
function parseFoot(value: unknown): Foot | null {
  if (isObject(value)) {
    return only(value, ["a", "b", "k"]) && typeof value.a === "string" && typeof value.b === "string" && isRatio(value.k) ? (value as unknown as Foot) : null;
  }
  return ["A", "B", "C", "D", "center", "circum", "incenter"].includes(value as string) ? (value as Foot) : null;
}

/** Null for anything `toSource` would not have written. */
export function parseSolid(source: unknown): Solid | null {
  if (!isObject(source) || source.kind !== "solid" || source.v !== 1 || !SHAPES.includes(source.shape as Shape)
    || !only(source, ["kind", "v", "shape", "base", "a", "b", "c", "angle", "h", "foot", "footName", "turn", "tilt", "names", "show", "points", "links", "angles"])) return null;
  const shape = source.shape as Shape;
  const base = (source.base ?? basesOf(shape)[0] ?? "rect") as Base;
  if (source.base !== undefined && !basesOf(shape).includes(base)) return null;
  const size = (key: "b" | "c" | "h", used: boolean) => (used ? within(source[key], 0.5, 20) : source[key] === undefined);
  if (!within(source.a, 0.5, 20) || !within(source.turn, -180, 180) || !within(source.tilt, 0, 90)) return null;
  if (!size("b", uses({ shape, base }, "b")) || !size("c", uses({ shape, base }, "c")) || !size("h", shape !== "sphere")) return null;
  if (uses({ shape, base }, "angle") ? !within(source.angle, 20, 160) : source.angle !== undefined) return null;
  const foot = source.foot === undefined ? null : parseFoot(source.foot);
  if (source.foot === undefined ? isPyramid(shape) : !foot || isRound(shape)) return null;
  if (source.footName !== undefined && (!foot || !isLabel(source.footName))) return null;
  const { names, show } = source;
  if (!Array.isArray(names) || names.length !== DEFAULT_NAMES[shape].length || !names.every(isLabel)) return null;
  if (!Array.isArray(show) || new Set(show).size !== show.length || !show.every((s) => SHOWS.includes(s))) return null;

  const list = (value: unknown, max: number, keys: string[]): Raw[] | null =>
    value === undefined ? [] : Array.isArray(value) && value.length <= max && value.every((v) => isObject(v) && only(v, keys)) ? (value as Raw[]) : null;
  const points = list(source.points, 20, ["id", "name", "a", "b", "k", "from"]);
  const links = list(source.links, 30, ["a", "b", "dash"]);
  const angles = list(source.angles, 20, ["a", "b", "c", "right"]);
  if (!points || !links || !angles) return null;
  const ids = new Set<unknown>();
  for (const p of points) {
    if (typeof p.id !== "string" || !/^p[0-9]{1,2}$/.test(p.id) || ids.has(p.id) || !isLabel(p.name)) return null;
    if (p.k !== undefined && (p.from !== undefined || !isRatio(p.k)) || p.from !== undefined && typeof p.from !== "string") return null;
    ids.add(p.id);
  }
  if (links.some((l) => l.dash !== undefined && l.dash !== true) || angles.some((t) => t.right !== undefined && t.right !== true)) return null;

  const defaults = newSolid(shape);
  const solid: Solid = {
    shape, base, a: source.a, b: (source.b as number) ?? defaults.b, c: (source.c as number) ?? defaults.c,
    angle: (source.angle as number) ?? defaults.angle, h: (source.h as number) ?? defaults.h,
    lean: isPrism(shape) && foot !== null, foot: foot ?? defaults.foot, ...(source.footName !== undefined ? { footName: source.footName as string } : {}), turn: source.turn, tilt: source.tilt,
    names: [...names], show: [...show] as Show[], points: points as Point[], links: links as Link[], angles: angles as Angle[],
  };
  if (hasHeight(solid) && !footFits(solid)) return null;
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

/** The base seen from above, A, B, C(, D) in turn. */
export function basePlan(solid: Pick<Solid, "base" | "a" | "b" | "c" | "angle">): V2[] {
  const { base, a, b, c } = solid;
  const x = a / 2, r = a / Math.sqrt(3);
  const cos = Math.cos((solid.angle * Math.PI) / 180), sin = Math.sin((solid.angle * Math.PI) / 180);
  switch (base) {
    case "equal": return [[-x, -r / 2], [x, -r / 2], [0, r]];
    case "rightA": return [[0, 0], [a, 0], [0, b]];
    case "rightB": return [[0, a], [0, 0], [b, 0]];
    case "iso": return [[0, 0], [a, 0], [a * cos, a * sin]];
    case "scalene": return [[0, 0], [a, 0], [b * cos, b * sin]];
    case "rect": return [[-x, -b / 2], [x, -b / 2], [x, b / 2], [-x, b / 2]];
    case "square": return [[-x, -x], [x, -x], [x, x], [-x, x]];
    case "rhombus": return [[0, 0], [a, 0], [a + a * cos, a * sin], [a * cos, a * sin]];
    case "parallelogram": return [[0, 0], [a, 0], [a + b * cos, b * sin], [b * cos, b * sin]];
    case "trapAB": return [[0, 0], [a, 0], [a, c], [0, b]];
    case "trapAD": return [[0, 0], [a, 0], [c, b], [0, b]];
    case "trapIso": return [[0, 0], [(a - c) / 2, -b], [(a + c) / 2, -b], [a, 0]];
  }
}

const between = (p: V3, q: V3, k: number): V3 => add(p, sub(q, p), k);
/** The foot of the perpendicular from p to line qr. */
export function footOn(p: V3, q: V3, r: V3): V3 {
  const d = sub(r, q);
  return add(q, d, dot(sub(p, q), d) / (dot(d, d) || 1));
}
const pointAt = (p: Point, at: Map<string, V3>): V3 | null => {
  const a = at.get(p.a), b = at.get(p.b), from = p.from === undefined ? undefined : at.get(p.from);
  if (!a || !b || (p.from !== undefined && !from)) return null;
  return from ? footOn(from, a, b) : between(a, b, p.k ?? 0.5);
};

/** Where the diagonals cross, or the centroid of a triangle. */
function centreOf(plan: V3[]): V3 {
  if (plan.length === 3) return [(plan[0][0] + plan[1][0] + plan[2][0]) / 3, (plan[0][1] + plan[1][1] + plan[2][1]) / 3, 0];
  const [A, B, C, D] = plan;
  const u = sub(C, A), w = sub(D, B);
  return between(A, C, cross(sub(B, A), w)[2] / cross(u, w)[2]);
}

function footAt(solid: Solid, plan: V3[]): V3 {
  const { foot } = solid;
  if (!hasHeight(solid) || foot === "center") return centreOf(plan);
  if (typeof foot === "object") {
    const at = new Map<string, V3>(baseRefs(solid.shape).map((ref, i) => [ref, plan[i]]));
    for (const p of solid.points) {
      const v = pointAt(p, at);
      if (v) at.set(p.id, v);
    }
    const a = at.get(foot.a), b = at.get(foot.b);
    return a && b ? between(a, b, foot.k) : centreOf(plan);
  }
  const vertex = vertexFoot(foot);
  if (vertex >= 0) return plan[vertex] ?? centreOf(plan);
  const [A, B, C] = plan;
  const la = Math.hypot(...sub(B, C)), lb = Math.hypot(...sub(C, A)), lc = Math.hypot(...sub(A, B));
  // Barycentric weights of the two centres.
  const w = foot === "incenter" ? [la, lb, lc]
    : [la * la * (lb * lb + lc * lc - la * la), lb * lb * (lc * lc + la * la - lb * lb), lc * lc * (la * la + lb * lb - lc * lc)];
  const sum = w[0] + w[1] + w[2];
  return [0, 1, 2].map((k) => (A[k] * w[0] + B[k] * w[1] + C[k] * w[2]) / sum) as V3;
}

/** The vertices (in `names` order) and, for a polyhedron, its faces with outward unit normals. */
export function model(solid: Solid): { vertices: V3[]; faces: Face[]; plan: V3[]; foot: V3 } {
  const { shape, h } = solid;
  const plan: V3[] = isRound(shape) ? [] : basePlan(solid).map((p) => [p[0], p[1], 0]);
  const foot: V3 = plan.length ? footAt(solid, plan) : [0, 0, 0];
  const top: V3 = [foot[0], foot[1], h];
  let vertices: V3[];
  let faces: number[][] = [];
  // An upright prism has ABC on top; a leaning one stands on ABC, with A' over the foot.
  const lid = (): V3[] => (solid.lean ? plan.map((p) => add(p, sub(top, plan[0]))) : plan);
  const upper = (): V3[] => plan.map((p) => [p[0], p[1], h]);
  if (shape === "pyramid4") {
    vertices = [top, ...plan];
    faces = [[4, 3, 2, 1], [0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1]];
  } else if (shape === "pyramid3") {
    vertices = [top, ...plan];
    faces = [[3, 2, 1], [0, 1, 2], [0, 2, 3], [0, 3, 1]];
  } else if (shape === "prism3") {
    vertices = [...(solid.lean ? plan : upper()), ...lid()];
    faces = [[0, 1, 2], [5, 4, 3], [0, 3, 4, 1], [1, 4, 5, 2], [2, 5, 3, 0]];
  } else if (shape === "box") {
    vertices = [...(solid.lean ? plan : upper()), ...lid()];
    faces = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  } else {
    vertices = shape === "sphere" ? [[0, 0, 0]] : [[0, 0, h], [0, 0, 0]];
  }
  const centre = vertices.reduce((s, v) => add(s, v, 1 / vertices.length), [0, 0, 0] as V3);
  return {
    vertices, plan, foot,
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

/**
 * The part of segment pq, as [from, to] in 0..1, that a convex solid hides, or null. For segments that leave the solid:
 * the points (s, t) for which p + s(q - p) + t.towards is inside form a convex polygon, and its shadow on s is that part.
 */
export function hiddenPart(p: V3, q: V3, faces: Face[], towards: V3): [number, number] | null {
  const u = sub(q, p);
  let polygon: V2[] = [[0, 0], [1, 0], [1, 1000], [0, 1000]];
  for (const face of faces) {
    const c0 = dot(face.normal, sub(p, face.at)) + 1e-6, cs = dot(face.normal, u), ct = dot(face.normal, towards);
    const value = (v: V2) => c0 + cs * v[0] + ct * v[1];
    polygon = polygon.flatMap((v, i) => {
      const w = polygon[(i + 1) % polygon.length], m = value(v), n = value(w);
      const cut: V2[] = m < 0 !== n < 0 ? [[v[0] + ((w[0] - v[0]) * m) / (m - n), v[1] + ((w[1] - v[1]) * m) / (m - n)]] : [];
      return m < 0 ? [v, ...cut] : cut;
    });
    if (!polygon.length) return null;
  }
  const from = Math.min(...polygon.map((v) => v[0])), to = Math.max(...polygon.map((v) => v[0]));
  return to - from > 1e-3 ? [from, to] : null;
}

export function positions(solid: Solid): Map<string, V3> {
  const { vertices, foot } = model(solid);
  const at = new Map<string, V3>(vertices.map((v, i) => [`v${i}`, v]));
  if (ownFoot(solid)) at.set("foot", foot);
  for (const p of solid.points) {
    const v = pointAt(p, at);
    if (v) at.set(p.id, v);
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
  const { vertices, faces, plan, foot } = model(solid);
  const at = positions(solid);
  // A polyhedron is centred on what is drawn of it; its foot may be outside the base.
  const seen = round ? [] : [...at.values()].map(flat);
  const span = (k: 0 | 1) => { const n = seen.map((p) => p[k]); return [Math.min(...n), Math.max(...n)]; };
  const [left, right] = round ? [0, 0] : span(0), [low, high] = round ? [0, 0] : span(1);
  const reach = round
    ? Math.max(a / 2 / 180, ((H / 2) * cE + (a / 2) * (shape === "sphere" ? 1 : sE)) / 155)
    : Math.max((right - left) / 2 / 190, (high - low) / 2 / 155);
  const K = 1 / reach;
  const screen = (p: V3): V2 => { const q = flat(p); return [CX + K * (q[0] - (left + right) / 2), CY - K * (q[1] - (low + high) / 2)]; };

  const on = (ref: string) => screen(at.get(ref)!);
  const out: Scene = { fill: "", solid: "", dashed: "", extra: "", extraDashed: "", marks: "", dots: [], labels: [], segments: [], points: [] };
  const segment = (from: string, to: string, p: V3, q: V3, kind: Segment["kind"], hidden: boolean) => {
    const s: Segment = { a: from, b: to, kind, hidden, p: screen(p), q: screen(q) };
    out.segments.push(s);
    const key = kind === "edge" ? (hidden ? "dashed" : "solid") : hidden ? "extraDashed" : "extra";
    out[key] += line(s.p, s.q);
  };
  const inside = (p: V3) => faces.every((face) => dot(face.normal, sub(p, face.at)) < 1e-6);
  const drawn: [V3, V3][] = [];
  const near = (p: V3, q: V3) => Math.hypot(...sub(p, q)) < 1e-6;
  const extra = (from: string, to: string, p: V3, q: V3, dash = false) => {
    if (near(p, q) || drawn.some(([m, n]) => (near(m, p) && near(n, q)) || (near(m, q) && near(n, p)))) return;
    drawn.push([p, q]);
    if (dash || round || (inside(p) && inside(q))) return segment(from, to, p, q, "extra", dash || round || isHidden(p, q, faces, towards));
    const [s0, s1] = hiddenPart(p, q, faces, towards) ?? [1, 1];
    if (s0 > 1e-3) segment(from, to, p, between(p, q, s0), "extra", false);
    if (s1 - s0 > 1e-3) segment(from, to, between(p, q, s0), between(p, q, s1), "extra", true);
    if (s1 < 1 - 1e-3) segment(from, to, between(p, q, s1), q, "extra", false);
  };
  const mark = (b: V3, p: V3, q: V3, square: boolean) => {
    const u = unit(p), w = unit(q);
    const size = Math.min((square ? 14 : 22) / K, 0.4 * Math.hypot(...p), 0.4 * Math.hypot(...q));
    const steps = square
      ? [add(b, u, size), add(add(b, u, size), w, size), add(b, w, size)]
      : Array.from({ length: 13 }, (_, i) => add(b, unit(add(add([0, 0, 0], u, 1 - i / 12), w, i / 12)), size));
    out.marks += `M${steps.map((s) => xy(screen(s))).join("L")}`;
  };
  const used = [...solid.links.flatMap((l) => [l.a, l.b]), ...solid.angles.flatMap((t) => [t.a, t.b, t.c]), ...solid.points.flatMap((p) => [p.a, p.b, p.from])];
  const footShown = ownFoot(solid) && (show.includes("height") || used.includes("foot"));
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
    const base = baseRefs(shape), top = topRef(shape), apex = at.get(top)!;
    const centre = centreOf(plan);
    const height = hasHeight(solid) && show.includes("height");
    if (height && ownFoot(solid)) extra(top, "foot", apex, foot);
    if (show.includes("diagonals")) {
      if (shape === "pyramid4") { extra("v1", "v3", vertices[1], vertices[3]); extra("v2", "v4", vertices[2], vertices[4]); }
      if (shape === "pyramid3") extra("v1", "median", vertices[1], mid(vertices[2], vertices[3]));
      if (shape === "box") extra("v0", "v6", vertices[0], vertices[6]);
    }
    if (shape === "pyramid4" && show.includes("diagonals") && !(footShown && near(foot, centre))) extras.push({ name: "O", at: centre });

    // How the foot is found: the lines it lies on, or its equal distances to the vertices or the sides.
    let along: V3 | null = null; // a base point in whose direction the right angle at the foot is marked
    if (hasHeight(solid)) {
      const onSide = (p: V3, q: V3) => plan.some((s, i) => {
        const d = sub(plan[(i + 1) % plan.length], s);
        return [p, q].every((v) => Math.hypot(...cross(sub(v, s), d)) < 1e-6 && dot(sub(v, s), d) > -1e-6 && dot(sub(v, s), d) < dot(d, d) + 1e-6);
      });
      const construct = height && show.includes("construct");
      const build = (from: string, to: string, p: V3, q: V3) => { if (construct && !onSide(p, q)) extra(from, to, p, q); };
      const vertex = vertexFoot(solid.foot);
      if (vertex >= 0) along = plan[(vertex + 1) % plan.length];
      else if (typeof solid.foot === "object") {
        const { a: from, b: to, k } = solid.foot;
        const p = at.get(from)!, q = at.get(to)!;
        along = Math.abs(k) > Math.abs(1 - k) ? p : q;
        if (k < 0 || k > 1) {
          if (onSide(p, q)) build("foot", k < 0 ? from : to, foot, k < 0 ? p : q);
          else build(k < 0 ? "foot" : from, k < 0 ? to : "foot", k < 0 ? foot : p, k < 0 ? q : foot);
        } else build(from, to, p, q);
      } else if (solid.foot === "center") {
        along = plan[0];
        if (plan.length === 4) { build(base[0], base[2], plan[0], plan[2]); build(base[1], base[3], plan[1], plan[3]); }
        else { build(base[0], "median", plan[0], mid(plan[1], plan[2])); build(base[1], "median", plan[1], mid(plan[2], plan[0])); }
      } else if (solid.foot === "circum") {
        along = plan[0];
        plan.forEach((p, i) => build("foot", base[i], foot, p));
      } else {
        plan.forEach((p, i) => {
          const q = plan[(i + 1) % 3], touch = footOn(foot, p, q);
          along ??= touch;
          build("foot", "side", foot, touch);
          if (construct && show.includes("right")) mark(touch, sub(foot, touch), sub(q, touch), true);
        });
      }
    }
    if (height && show.includes("right") && along) mark(foot, sub(apex, foot), sub(along, foot), true);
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
    const b = at.get(angle.b)!;
    mark(b, sub(at.get(angle.a)!, b), sub(at.get(angle.c)!, b), !!angle.right);
  }

  out.points = [...at.keys()].map((ref) => ({ ref, name: nameOf(solid, ref), at: on(ref) }));
  for (const p of solid.points) out.dots.push(on(p.id));
  if (footShown) out.dots.push(on("foot"));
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
    if (point.ref === "foot" && !footShown) continue;
    if (round) {
      const fixed = point.ref === "v0" ? (shape === "cone" ? UP : shape === "sphere" ? DOWN : RIGHT) : point.ref === "v1" && shape === "cone" ? DOWN : RIGHT;
      place(point.at, point.name, [], fixed);
    } else place(point.at, point.name, lines(point.at), DOWN);
  }
  for (const p of extras) place(screen(p.at), p.name, lines(screen(p.at)), DOWN);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------

export const inWords = (k: number) => {
  for (const d of [1, 2, 3, 4, 5]) if (Math.abs(k * d - Math.round(k * d)) < 1e-6) return d === 1 ? String(Math.round(k)) : `${Math.round(k * d)}/${d}`;
  return String(Math.round(k * 100) / 100).replace(".", ",");
};

/** "trung điểm của AB", "điểm trên AB sao cho AH = 2/3 AB". */
export function describePoint(name: string, a: string, b: string, k = 0.5) {
  if (k === 0.5) return `trung điểm của ${a}${b}`;
  if (k === 2) return `điểm đối xứng với ${a} qua ${b}`;
  if (k === -1) return `điểm đối xứng với ${b} qua ${a}`;
  const where = k > 1 ? `điểm trên tia đối của tia ${b}${a}` : k < 0 ? `điểm trên tia đối của tia ${a}${b}` : `điểm trên đoạn ${a}${b}`;
  return `${where} sao cho ${a}${name} = ${inWords(Math.abs(k))} ${a}${b}`;
}

export function describeBase(solid: Solid) {
  const [A, B, C, D] = baseRefs(solid.shape).map((r) => nameOf(solid, r));
  return {
    equal: "tam giác đều", rightA: `tam giác vuông tại ${A}`, rightB: `tam giác vuông tại ${B}`, iso: `tam giác cân tại ${A}`, scalene: "tam giác",
    rect: solid.a === solid.b ? "hình vuông" : "hình chữ nhật", square: "hình vuông", rhombus: "hình thoi", parallelogram: "hình bình hành",
    trapAB: `hình thang vuông tại ${A} và ${B}`, trapAD: `hình thang vuông tại ${A} và ${D}`, trapIso: `hình thang cân đáy lớn ${A}${D}, đáy nhỏ ${B}${C}`,
  }[solid.base];
}

/** What the foot of the height is, or "" for a solid without one. */
export function describeFoot(solid: Solid) {
  if (!hasHeight(solid)) return "";
  const refs = baseRefs(solid.shape), all = refs.map((r) => nameOf(solid, r)).join("");
  const top = nameOf(solid, topRef(solid.shape)), H = footName(solid), { foot } = solid;
  const vertex = vertexFoot(foot);
  if (vertex >= 0) return `${top}${nameOf(solid, refs[vertex])} vuông góc với đáy`;
  const what = typeof foot === "object" ? describePoint(H, nameOf(solid, foot.a), nameOf(solid, foot.b), foot.k)
    : foot === "center" ? (refs.length === 3 ? `trọng tâm tam giác ${all}` : `giao điểm hai đường chéo của đáy`)
    : foot === "circum" ? `tâm đường tròn ngoại tiếp tam giác ${all}` : `tâm đường tròn nội tiếp tam giác ${all}`;
  return `${top}${H} vuông góc với đáy, ${H} là ${what}`;
}

/** The sentence for blind students that follows the figure until the teacher writes one. */
export function describe(solid: Solid) {
  const { shape, names } = solid;
  const written = formatNames(shape, names);
  const foot = describeFoot(solid);
  const say = isPyramid(shape) ? `Hình chóp ${written} có đáy là ${describeBase(solid)}`
    : solid.lean && isPrism(shape) ? `Lăng trụ xiên ${written} có đáy là ${describeBase(solid)}`
    : shape === "prism3" ? `Lăng trụ đứng ${written}${solid.base === "equal" ? "" : ` có đáy là ${describeBase(solid)}`}`
    : shape === "box" ? (solid.base === "rect" || solid.base === "square" ? `Hình hộp chữ nhật ${written}` : `Lăng trụ đứng ${written} có đáy là ${describeBase(solid)}`)
    : shape === "cone" ? `Hình nón đỉnh ${names[0]}, tâm đáy ${names[1]}`
    : shape === "cylinder" ? `Hình trụ có trục ${names[0]}${names[1]}` : `Mặt cầu tâm ${names[0]}`;
  const n = (ref: string) => nameOf(solid, ref);
  return [
    `${say}${foot ? `, ${foot}` : ""}.`,
    ...solid.points.map((p) => p.from ? `${p.name} là hình chiếu vuông góc của ${n(p.from)} trên ${n(p.a)}${n(p.b)}.` : `${p.name} là ${describePoint(p.name, n(p.a), n(p.b), p.k)}.`),
    ...(solid.links.length ? [`Có đoạn thẳng ${solid.links.map((l) => n(l.a) + n(l.b)).join(", ")}.`] : []),
    ...solid.angles.map((t) => `Góc ${n(t.a)}${n(t.b)}${n(t.c)} ${t.right ? "được đánh dấu vuông" : "được đánh dấu"}.`),
  ].join(" ").slice(0, 500);
}
