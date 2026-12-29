import assert from "node:assert/strict";
import test from "node:test";
import {
  describe, formatNames, HEIGHT, isAngle, isHidden, model, newSolid, nextPointId, parseNames, parseSolid, positions, prune,
  removePoint, scene, SHAPES, toSource, viewer, WIDTH, wrapTurn, type Solid, type V3,
} from "./solid.ts";

const POLYHEDRA = ["pyramid4", "pyramid3", "prism3", "box"] as const;
const hidden = (solid: Solid, kind = "edge") =>
  scene(solid).segments.filter((s) => s.kind === kind && s.hidden).map((s) => `${s.a}-${s.b}`).sort();
const view = (shape: Solid["shape"], turn: number, tilt: number, more: Partial<Solid> = {}): Solid => ({ ...newSolid(shape), turn, tilt, ...more });

test("a box seen from one corner hides the three edges at the far corner", () => {
  // Towards +x +y from above: corner 4 (bottom, -x -y; refs 0..3 are on top) is the far one.
  assert.deepEqual(hidden(view("box", 45, 30)), ["v0-v4", "v4-v5", "v4-v7"]);
});

test("degenerate views of a box", () => {
  // Level with the base and face on: only the face towards the viewer (x = +) is seen.
  assert.equal(hidden(view("box", 0, 0)).length, 8);
  // Straight from above: everything but the top face.
  assert.equal(hidden(view("box", 0, 90)).length, 8);
  assert.ok(!hidden(view("box", 30, 90)).includes("v0-v1"));
  // One face edge-on, two seen.
  assert.equal(hidden(view("box", 45, 0)).length, 5);
});

test("a pyramid from above shows every edge to its apex and hides none but what lies under it", () => {
  assert.deepEqual(hidden(view("pyramid4", 0, 90, { foot: "center" })), []);
  // The default view of the design: the two base edges through D and the edge SD at the back.
  assert.deepEqual(hidden(view("pyramid4", -62, 20)), ["v0-v4", "v1-v4", "v3-v4"]);
  // Level with the base, the base face is edge-on and its far edge is hidden.
  assert.deepEqual(hidden(view("pyramid3", 90, 0, { foot: "center" })), ["v1-v2"]);
});

test("every edge agrees with looking a step towards the viewer: hidden when that step goes into the solid", () => {
  for (const shape of POLYHEDRA) {
    for (const foot of ["A", "center"] as const) {
      const solid = newSolid(shape);
      const { vertices, faces } = model({ ...solid, foot });
      for (let turn = -173; turn < 180; turn += 17) {
        for (let tilt = 3; tilt < 90; tilt += 11) {
          const d = viewer(turn, tilt);
          for (let i = 0; i < vertices.length; i++) {
            for (let j = i + 1; j < vertices.length; j++) {
              const step = vertices[i].map((v, k) => (v + vertices[j][k]) / 2 + d[k] * 1e-4) as V3;
              const inside = faces.every((f) => f.normal.reduce((s, n, k) => s + n * (step[k] - f.at[k]), 0) < -1e-9);
              assert.equal(isHidden(vertices[i], vertices[j], faces, d), inside, `${shape} ${foot} v${i}-v${j} at ${turn},${tilt}`);
            }
          }
        }
      }
    }
  }
});

test("links: dashed through the inside, solid on a face that is seen, dashed when asked", () => {
  const box = view("box", 45, 30, {
    links: [{ a: "v0", b: "v6" }, { a: "v0", b: "v2" }, { a: "v4", b: "v6" }, { a: "v1", b: "v3", dash: true }], show: [],
  });
  assert.deepEqual(hidden(box, "extra"), ["v0-v6", "v1-v3", "v4-v6"]);
  for (const shape of ["cone", "cylinder"] as const) {
    assert.deepEqual(hidden(view(shape, 0, 20, { links: [{ a: "v0", b: "v1" }] }), "extra"), ["v0-v1"]);
  }
});

test("midpoints of midpoints and what hangs on a removed point", () => {
  const solid: Solid = {
    ...newSolid("box"),
    points: [{ id: "p0", name: "M", a: "v4", b: "v5" }, { id: "p1", name: "N", a: "p0", b: "v6" }],
    links: [{ a: "p1", b: "v0" }],
    angles: [{ a: "v0", b: "p1", c: "v6", right: true }],
  };
  const at = positions(solid);
  assert.deepEqual(at.get("p0"), [0, -1.5, 0]);
  assert.deepEqual(at.get("p1"), [1, 0, 0]);
  assert.equal(nextPointId(solid), "p2");
  const without = removePoint(solid, "p0");
  assert.deepEqual([without.points, without.links, without.angles], [[], [], []]);
  assert.equal(prune({ ...solid, shape: "prism3" }).points.length, 1); // v6 is gone, so N is too
  assert.equal(isAngle(solid, "v4", "p0", "v5"), false);
  assert.equal(isAngle(solid, "v0", "v4", "v5"), true);
});

test("labels stay inside the picture from every side", () => {
  for (const shape of SHAPES) {
    const long = shape === "box" ? { names: Array.from({ length: 8 }, (_, i) => `${"W".repeat(19)}${i}`) } : {};
    for (const more of [{}, long, { a: 20, b: 0.5, h: 0.5 }, { a: 0.5, b: 0.5, h: 20 }, { foot: "center" as const }]) {
      for (let turn = -180; turn <= 180; turn += 30) {
        for (let tilt = 0; tilt <= 90; tilt += 15) {
          const picture = scene(view(shape, turn, tilt, more));
          assert.ok(picture.labels.length >= newSolid(shape).names.length);
          for (const l of picture.labels) {
            assert.ok(l.x - l.width / 2 >= 0 && l.x + l.width / 2 <= WIDTH && l.y >= 16 && l.y <= HEIGHT - 4, `${shape} ${turn},${tilt} ${l.text}`);
          }
          assert.doesNotMatch(picture.solid + picture.dashed + picture.fill + picture.extra + picture.extraDashed + picture.marks, /NaN|Infinity/);
        }
      }
    }
  }
});

test("a cone seen from far enough above has its whole rim in full line", () => {
  assert.equal(scene(view("cone", 0, 80, { h: 2 })).dashed, "");
  assert.notEqual(scene(view("cone", 0, 10)).dashed, "");
});

test("turning further than half a circle stays within what the server takes", () => {
  assert.deepEqual([wrapTurn(190), wrapTurn(-190), wrapTurn(-900), wrapTurn(725)], [-170, 170, -180, 5]);
});

test("names", () => {
  assert.equal(formatNames("pyramid4", ["S", "A", "B", "C", "D"]), "S.ABCD");
  assert.equal(formatNames("cylinder", ["O", "O'"]), "O.O'");
  assert.deepEqual(parseNames("prism3", "MNP.M'N'P'"), ["M", "N", "P", "M'", "N'", "P'"]);
  assert.equal(parseNames("pyramid4", "S.ABC"), null);
});

test("a source comes back as it was written, for every shape", () => {
  for (const shape of SHAPES) {
    const solid = newSolid(shape);
    if (solid.names.length > 1) {
      solid.points = [{ id: "p3", name: "M", a: "v0", b: "v1" }];
      solid.links = [{ a: "p3", b: "v0", dash: true }];
      solid.angles = [{ a: "v0", b: "p3", c: "v1", right: true }];
    }
    const source = toSource(solid);
    const read = parseSolid(JSON.parse(JSON.stringify(source)));
    assert.ok(read, shape);
    assert.deepEqual(toSource(read), source);
    assert.ok(describe(read).length > 0);
  }
  assert.equal("b" in toSource(newSolid("cone")), false);
  assert.equal("h" in toSource(newSolid("sphere")), false);
});

test("a source the server would refuse is not opened", () => {
  const good = toSource(newSolid("pyramid4")) as Record<string, unknown>;
  const bad: unknown[] = [
    null, "x", [], { ...good, kind: "plane" }, { ...good, v: 2 }, { ...good, shape: "torus" }, { ...good, extra: 1 },
    { ...good, a: 30 }, { ...good, tilt: -1 }, { ...good, turn: 181 }, { ...good, b: undefined }, { ...good, foot: "E" },
    { ...good, names: ["S"] }, { ...good, names: ["<b>", "A", "B", "C", "D"] }, { ...good, show: ["shade", "shade"] },
    { ...good, points: [{ id: "q1", name: "M", a: "v0", b: "v1" }] }, { ...good, points: [{ id: "p0", name: "M", a: "v0", b: "v0" }] },
    { ...good, links: [{ a: "v0", b: "v9" }] }, { ...good, links: [{ a: "v0", b: "v1", dash: false }] },
    { ...good, angles: [{ a: "v0", b: "v1" }] },
    { ...toSource(newSolid("box")), foot: "A" },
  ];
  for (const source of bad) assert.equal(parseSolid(source), null, JSON.stringify(source));
});
