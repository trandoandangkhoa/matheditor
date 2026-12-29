import assert from "node:assert/strict";
import test from "node:test";
import { CASES, caseSolid } from "./solid-cases.ts";
import {
  basesOf, describe, describeFoot, HEIGHT, hiddenPart, model, newSolid, parseSolid, positions, prune, removePoint, scene, toSource, viewer,
  WIDTH, withShape, type Solid, type V3,
} from "./solid.ts";

const sub = (p: V3, q: V3): V3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const dot = (p: V3, q: V3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const near = (x: number, y: number, what = "") => assert.ok(Math.abs(x - y) < 1e-9, `${what}: ${x} is not ${y}`);

/** Lengths, angles in degrees, and planes' angles of a case, by the letters of its problem. */
function measure(id: string) {
  const solid = caseSolid(CASES.find((c) => c.id === id)!);
  const at = new Map<string, V3>();
  const { vertices, foot } = model(solid);
  solid.names.forEach((n, i) => at.set(n, vertices[i]));
  const byRef = positions(solid);
  for (const p of solid.points) at.set(p.name, byRef.get(p.id)!);
  at.set("H", foot);
  const p = (n: string) => { const v = at.get(n); assert.ok(v, `${id} has no ${n}`); return v; };
  const d = (a: string, b: string) => Math.hypot(...sub(p(a), p(b)));
  const degrees = (cos: number) => (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  const angle = (a: string, b: string, c: string) => degrees(dot(sub(p(a), p(b)), sub(p(c), p(b))) / d(a, b) / d(c, b));
  const normal = (a: string, b: string, c: string) => cross(sub(p(b), p(a)), sub(p(c), p(a)));
  const planes = (one: string[], two: string[]) => {
    const m = normal(one[0], one[1], one[2]), n = normal(two[0], two[1], two[2]);
    return degrees(Math.abs(dot(m, n)) / Math.hypot(...m) / Math.hypot(...n));
  };
  const lines = (a: string, b: string, c: string, e: string) => degrees(Math.abs(dot(sub(p(b), p(a)), sub(p(e), p(c)))) / d(a, b) / d(c, e));
  return { d, angle, planes, lines };
}
const ABC = ["A", "B", "C"];
const { sqrt } = Math;

/** What each problem gives (and the results its explanation states), measured on the figure. */
const CONDITIONS: Record<string, (m: ReturnType<typeof measure>) => void> = {
  "sa-vuong": ({ d, angle }) => { near(d("A", "B"), d("B", "C")); near(angle("D", "A", "B"), 90); near(d("S", "A"), d("A", "B") * sqrt(2)); near(angle("S", "A", "C"), 90); },
  "sa-tam-giac-vuong": ({ d, angle }) => { near(angle("A", "B", "C"), 90); near(d("A", "B") / d("B", "C"), 3 / 4); near(angle("S", "A", "B"), 90); near(angle("S", "B", "C"), 90); },
  "hai-mat-vuong": ({ planes }) => { near(planes(["S", "A", "B"], ABC), 90); near(planes(["S", "A", "D"], ABC), 90); },
  "chop-deu-3": ({ d }) => { for (const v of ABC) near(d("S", v) / d("A", "B"), 3 / 2); near(d("A", "H") / d("A", "M"), 2 / 3); },
  "chop-deu-4": ({ d }) => { for (const v of ["A", "B", "C", "D"]) near(d("S", v), d("A", "B")); near(d("H", "A"), d("H", "C")); },
  "mat-deu-vuong": ({ d, planes }) => { near(d("S", "A"), d("A", "B")); near(d("S", "B"), d("A", "B")); near(planes(["S", "A", "B"], ABC), 90); near(d("S", "H"), (d("A", "B") * sqrt(3)) / 2); },
  "mat-deu-tam-giac": ({ d, lines, planes }) => { near(d("S", "A"), d("A", "B")); near(d("S", "B"), d("A", "C")); near(planes(["S", "A", "B"], ABC), 90); near(lines("C", "H", "A", "B"), 90); },
  "sbc-deu": ({ d, angle, planes }) => {
    near(angle("B", "A", "C"), 90); near(angle("A", "B", "C"), 30); near(d("S", "B"), d("B", "C")); near(d("S", "C"), d("B", "C"));
    near(planes(["S", "B", "C"], ABC), 90); near(d("S", "A"), d("S", "B"));
  },
  "sbc-30": ({ d, angle, planes }) => {
    near(angle("A", "B", "C"), 90); near(d("B", "A"), 3); near(d("B", "C"), 4); near(d("S", "B"), 2 * sqrt(3)); near(angle("S", "B", "C"), 30);
    near(planes(["S", "B", "C"], ABC), 90); near(d("B", "H"), 3); near(d("S", "H"), sqrt(3));
  },
  "sab-vuong-tai-s": ({ d, angle, planes }) => {
    near(d("A", "B"), 4); near(d("S", "A"), 2); near(d("S", "B"), 2 * sqrt(3)); near(angle("A", "S", "B"), 90); near(planes(["S", "A", "B"], ABC), 90); near(d("A", "H"), 1);
  },
  "h-tren-ac": ({ d }) => { near(d("S", "A"), d("A", "B")); near(d("A", "H"), d("A", "C") / 4); near(d("S", "H"), (d("A", "B") * sqrt(14)) / 4); },
  "ha-2hb": ({ d, angle }) => {
    near(d("A", "B"), d("B", "C")); near(d("A", "B"), d("C", "A")); near(d("H", "A"), 2 * d("H", "B")); near(angle("S", "C", "H"), 60);
    near(d("H", "C"), (d("A", "B") * sqrt(7)) / 3); near(d("S", "H"), (d("A", "B") * sqrt(21)) / 3);
  },
  "canh-ben-bang": ({ d, angle }) => { near(angle("A", "B", "C"), 90); near(d("S", "A"), d("S", "B")); near(d("S", "B"), d("S", "C")); },
  "thang-vuong-ad": ({ d, angle, planes, lines }) => {
    near(angle("D", "A", "B"), 90); near(angle("A", "D", "C"), 90); near(d("A", "B"), d("A", "D")); near(d("A", "B"), 2 * d("C", "D")); near(d("H", "A"), d("H", "D"));
    for (const v of ["B", "C"]) near(planes(["S", v, "H"], ABC), 90);
    near(planes(["S", "B", "C"], ABC), 60); near(angle("S", "K", "H"), 60); near(lines("H", "K", "B", "C"), 90); near(d("H", "K"), (6 * sqrt(5)) / 5);
  },
  "thoi-60": ({ d, angle }) => { near(d("A", "B"), d("B", "C")); near(d("C", "D"), d("D", "A")); near(angle("B", "A", "D"), 60); near(d("S", "A"), d("S", "B")); near(d("S", "B"), d("S", "D")); },
  "thang-vuong-ab": ({ d, angle }) => {
    near(angle("D", "A", "B"), 90); near(angle("A", "B", "C"), 90); near(d("A", "B"), d("B", "C")); near(d("A", "D"), 2 * d("B", "C")); near(d("S", "A"), 2 * sqrt(2));
    near(angle("S", "A", "B"), 90); near(angle("A", "C", "D"), 90); near(angle("S", "C", "D"), 90); near(d("C", "E"), 2);
  },
  "nua-luc-giac": ({ d, angle }) => {
    for (const [a, b] of ["AB", "BC", "CD"]) near(d(a, b), d("A", "D") / 2);
    near(angle("A", "C", "D"), 90); near(angle("A", "B", "D"), 90); near(angle("S", "A", "D"), 90);
  },
  "lt-trung-diem-bc": ({ d, angle }) => {
    near(angle("B", "A", "C"), 90); near(d("A", "C"), d("A", "B") * sqrt(3)); near(d("A", "A'"), 2 * d("A", "B")); near(d("H", "B"), d("H", "C")); near(angle("A'", "H", "A"), 90); near(d("A'", "H"), 2 * sqrt(3));
  },
  "lt-trong-tam": ({ d, angle }) => { near(d("A", "B"), d("B", "C")); near(angle("A'", "A", "H"), 60); near(d("H", "A"), d("H", "B")); near(d("H", "A"), d("H", "C")); near(d("A'", "H"), d("A", "B")); },
  "lt-trung-diem-ab": ({ d, angle }) => { near(d("H", "A"), d("H", "B")); near(angle("A'", "C", "H"), 60); near(d("A'", "H"), 1.5 * d("A", "B")); near(d("A", "A'"), d("C", "C'")); },
  "lt-tam-o": ({ d, angle, planes, lines }) => {
    near(d("A", "D"), d("A", "B") * sqrt(3)); near(angle("D", "A", "B"), 90); near(d("H", "A"), d("H", "C")); near(d("H", "B"), d("H", "D"));
    near(planes(["A", "D", "A'"], ABC), 60); near(angle("A'", "E", "H"), 60); near(lines("H", "E", "A", "D"), 90);
  },
  "cn-dm": ({ d, lines, planes }) => {
    near(lines("C", "N", "D", "M"), 90); near(d("C", "H") + d("H", "N"), d("C", "N")); near(d("D", "H") + d("H", "M"), d("D", "M")); near(d("S", "H"), d("A", "B") * sqrt(3));
    near(planes(["S", "N", "C"], ABC), 90);
  },
  "mat-ben-cung-goc": ({ d, planes }) => {
    near(d("A", "B"), 5); near(d("B", "C"), 6); near(d("C", "A"), 7);
    for (const [a, b] of ["AB", "BC", "CA"]) near(planes(["S", a, b], ABC), 60);
    near(d("S", "H"), 2 * sqrt(2));
  },
  "ngoai-tiep-ngoai-day": ({ d, angle }) => {
    near(d("A", "B"), d("A", "C")); near(angle("B", "A", "C"), 120); near(d("S", "A"), d("S", "B")); near(d("S", "B"), d("S", "C")); near(d("H", "A"), d("A", "B")); near(d("H", "B"), d("A", "B"));
  },
  "sab-scb-vuong": ({ d, angle }) => { near(angle("A", "B", "C"), 90); near(d("B", "A"), d("B", "C")); near(angle("S", "A", "B"), 90); near(angle("S", "C", "B"), 90); near(d("H", "A"), d("A", "B")); near(angle("A", "H", "C"), 90); },
};

test("every case has its conditions, its own id, and a height that is one", () => {
  assert.deepEqual(CASES.map((c) => c.id).sort(), Object.keys(CONDITIONS).sort());
  for (const c of CASES) {
    const { angle } = measure(c.id);
    const top = c.shape === "prism3" || c.shape === "box" ? "A'" : "S";
    if (c.draw.foot !== "A") for (const v of ABC) near(angle(top, "H", v), 90, `${c.id} ${v}`);
  }
});
for (const c of CASES) test(`${c.level}: ${c.name}`, () => CONDITIONS[c.id](measure(c.id)));

test("every case is drawn, described, and comes back from its source", () => {
  for (const c of CASES) {
    const solid = caseSolid(c);
    assert.deepEqual(prune(solid), solid, c.id);
    const source = toSource(solid);
    const read = parseSolid(JSON.parse(JSON.stringify(source)));
    assert.ok(read, c.id);
    assert.deepEqual(toSource(read), source);
    assert.deepEqual(scene(read), scene(solid));
    assert.match(describeFoot(solid), /vuông góc với đáy/);
    assert.ok(describe(solid).length < 500);
    const picture = scene(solid);
    assert.ok(picture.marks, c.id);
    for (const p of picture.points) assert.ok(p.at[0] >= 0 && p.at[0] <= WIDTH && p.at[1] >= 0 && p.at[1] <= HEIGHT, c.id);
  }
});

test("where a solid hides a segment that leaves it agrees with looking from points along it", () => {
  for (const c of CASES) {
    const solid = caseSolid(c);
    const { faces, foot, vertices } = model(solid);
    const inside = (p: V3) => faces.every((f) => dot(f.normal, sub(p, f.at)) < -1e-5);
    for (let turn = -171; turn < 180; turn += 40) {
      for (const tilt of [7, 33, 71]) {
        const eye = viewer(turn, tilt);
        for (const v of vertices) {
          const part = hiddenPart(foot, v, faces, eye);
          for (let s = 0.05; s < 1; s += 0.1) {
            if (part && part.some((edge) => Math.abs(edge - s) < 0.02)) continue;
            const p = foot.map((x, k) => x + (v[k] - x) * s) as V3;
            const covered = Array.from({ length: 1500 }, (_, i) => 0.001 + i * 0.01).some((t) => inside(p.map((x, k) => x + eye[k] * t) as V3));
            if (covered) assert.ok(part && s > part[0] && s < part[1], `${c.id} ${turn},${tilt} at ${s}`);
          }
        }
      }
    }
  }
});

test("each base with each foot gives a finite figure, also when flat or turned", () => {
  for (const shape of ["pyramid4", "pyramid3", "prism3", "box"] as const) {
    for (const base of basesOf(shape)) {
      for (const foot of ["A", "B", "C", "D", "center", "circum", "incenter"] as const) {
        for (const sizes of [{}, { a: 20, b: 0.5, c: 20, h: 0.5, angle: 160 }, { a: 0.5, b: 20, c: 0.5, h: 20, angle: 20 }]) {
          const solid = prune({ ...newSolid(shape), lean: shape === "prism3" || shape === "box", base, foot, ...sizes });
          for (const [turn, tilt] of [[-62, 20], [0, 0], [90, 90], [133, 45]]) {
            const picture = scene({ ...solid, turn, tilt });
            assert.doesNotMatch(JSON.stringify(picture), /NaN|Infinity|null/, `${shape} ${base} ${foot}`);
          }
          assert.ok(parseSolid(toSource(solid)), `${shape} ${base} ${foot}`);
        }
      }
    }
  }
});

test("a figure saved before there were other bases and feet opens as it was", () => {
  const old = { kind: "solid", v: 1, shape: "pyramid3", a: 4, h: 4.5, foot: "center", turn: -62, tilt: 20, names: ["S", "A", "B", "C"], show: ["height", "shade"] };
  const read = parseSolid(old)!;
  assert.deepEqual(toSource(read), old);
  assert.equal(scene(read).marks, "");
  assert.ok(parseSolid({ kind: "solid", v: 1, shape: "box", a: 4, b: 3, h: 4.5, turn: 0, tilt: 20, names: ["A", "B", "C", "D", "A'", "B'", "C'", "D'"], show: [] }));
});

test("a foot goes back to the centre when what it stands on is gone", () => {
  const solid = caseSolid(CASES.find((c) => c.id === "cn-dm")!);
  assert.equal(removePoint(solid, "p0").foot, "center");
  assert.equal(removePoint(solid, "p1").foot, solid.foot);
  const other = withShape(solid, "prism3", ["A", "B", "C", "A'", "B'", "C'"]);
  assert.deepEqual([other.base, other.lean], ["equal", false]);
  assert.ok(parseSolid(toSource(other)));
});

test("feet that cannot be are refused", () => {
  const good = toSource(newSolid("pyramid4")) as Record<string, unknown>;
  const bad: Partial<Record<string, unknown>>[] = [
    { foot: "incenter" }, { foot: "circum" }, { foot: { a: "v1", b: "v1", k: 0.5 } }, { foot: { a: "v0", b: "v1", k: 0.5 } }, { foot: { a: "v1", b: "p0", k: 0.5 } },
    { foot: { a: "v1", b: "v2", k: 9 } }, { foot: { a: "v1", b: "v2", k: 0.5, x: 1 } }, { base: "equal" }, { base: "rhombus" }, { base: "rhombus", b: undefined, angle: 5 }, { footName: "<" },
    { points: [{ id: "p0", name: "K", a: "v1", b: "v2", from: "v1" }] }, { points: [{ id: "p0", name: "K", a: "v1", b: "v2", from: "v0", k: 0.5 }] }, { points: [{ id: "p0", name: "K", a: "v1", b: "foot" }] },
  ];
  for (const more of bad) assert.equal(parseSolid({ ...good, ...more }), null, JSON.stringify(more));
  const solid: Solid = { ...newSolid("pyramid4"), foot: "center", points: [{ id: "p0", name: "K", a: "v1", b: "foot" }] };
  assert.ok(parseSolid(toSource(solid)));
});
