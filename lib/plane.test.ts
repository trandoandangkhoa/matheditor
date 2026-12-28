import assert from "node:assert/strict";
import test from "node:test";
import { compile } from "./expression.ts";
import { labelSide, newPlane, parseInput, parsePlane, removeObject, sample, tickStep, type Plane, type PlanePoint } from "./plane.ts";

const at = (text: string, x = 0) => compile(text)!(x);

test("formulas: precedence, -x^2, implicit multiplication, functions", () => {
  assert.equal(at("1+2*3"), 7);
  assert.equal(at("2^3^2"), 512);
  assert.equal(at("8/2/2"), 2);
  assert.equal(at("-x^2", 3), -9);
  assert.equal(at("2x+1", 3), 7);
  assert.equal(at("(x+1)(x-1)", 3), 8);
  assert.equal(at("x sin(x)", Math.PI / 2), Math.PI / 2);
  assert.equal(at("log(100) + ln(e)"), 3);
  assert.equal(at("2^-1"), 0.5);
  assert.equal(at("(2x - 1) / (x + 1)", 2), 1);
});

test("formulas: anything else is refused, and depth is limited", () => {
  for (const bad of ["", "alert(1)", "x.constructor", "constructor", "toString(x)", "(x", "x)", "xsin(x)", "x 2", "2.", ".5", "1,5", "x+", "a", "x\n"])
    assert.equal(compile(bad), null, bad);
  assert.equal(compile("(".repeat(60) + "x" + ")".repeat(60)), null);
  assert.equal(compile("-".repeat(199) + "x"), null);
  assert.equal(compile("x+".repeat(100) + "x"), null); // over 200 characters
});

/** Whether any drawn step goes from one side of x to the other. */
const joins = ([xs, ys]: [number[], number[]], x: number) =>
  xs.some((v, i) => i > 0 && xs[i - 1] < x && v >= x && !Number.isNaN(ys[i - 1]) && !Number.isNaN(ys[i]));

test("a graph breaks at poles and jumps, not where it is only steep", () => {
  assert.equal(joins(sample(compile("(2x-1)/(x+1)")!, -8, 8, -6, 6), -1), false);
  assert.equal(joins(sample(compile("1/x")!, -8, 8, -6, 6), 0), false);
  assert.equal(joins(sample(compile("tan(x)")!, -8, 8, -6, 6), Math.PI / 2), false);
  assert.equal(joins(sample(compile("abs(x)/x")!, -8, 8, -6, 6), 0), false);
  assert.equal(joins(sample(compile("100x")!, -8, 8, -6, 6), 0.001), true);
  const [xs, ys] = sample(compile("x^2")!, -8, 8, -6, 6);
  assert.equal(xs.length, ys.length);
  assert.ok(ys.every((y) => !Number.isNaN(y)));
});

test("a graph reaches the edge of its domain", () => {
  const [xs, ys] = sample(compile("sqrt(4-x^2)")!, -8, 8, -6, 6);
  const drawn = xs.map((x, i) => [x, ys[i]]).filter(([, y]) => !Number.isNaN(y));
  assert.ok(drawn[0][1] < 0.001 && Math.abs(drawn[0][0] + 2) < 0.001);
  assert.ok(drawn.at(-1)![1] < 0.001 && Math.abs(drawn.at(-1)![0] - 2) < 0.001);
});

test("the input box", () => {
  assert.deepEqual(parseInput("y = x^2 - 3x + 2"), { kind: "graph", expr: "x^2 - 3x + 2" });
  assert.deepEqual(parseInput("f(x) = 1,5x"), { kind: "graph", expr: "1.5x" });
  assert.deepEqual(parseInput("y = 2"), { kind: "graph", expr: "2" });
  assert.deepEqual(parseInput("x = −1"), { kind: "vline", x: -1 });
  assert.deepEqual(parseInput("I(-1; 2)"), { kind: "point", x: -1, y: 2, label: "I" });
  assert.deepEqual(parseInput("M = (1,5; 1/2)"), { kind: "point", x: 1.5, y: 0.5, label: "M" });
  assert.deepEqual(parseInput("(0;0)"), { kind: "point", x: 0, y: 0 });
  for (const bad of ["y =", "x = x", "I(x; 1)", "I(1, 2)", "alert(1)", ""]) assert.equal(parseInput(bad), null, bad);
});

const full: Plane = {
  ...newPlane(),
  objects: [
    { id: "o1", kind: "point", x: 0, y: 0, label: "A" },
    { id: "o2", kind: "point", x: 4, y: 0 },
    { id: "o3", kind: "point", x: 1, y: 3, hidden: true },
    { id: "o4", kind: "polygon", points: ["o1", "o2", "o3"], fill: true },
    { id: "o5", kind: "angle", a: "o2", b: "o1", c: "o3", show_value: true },
    { id: "o6", kind: "circle", center: "o1", radius: 2, dash: true, color: "red" },
    { id: "o7", kind: "circle", center: "o1", through: "o2" },
    { id: "o8", kind: "graph", expr: "x^2", from: 0, to: 2 },
    { id: "o9", kind: "vline", x: -1 },
    { id: "o10", kind: "text", x: 1, y: 1, text: "(C)" },
    { id: "o11", kind: "line", a: "o1", b: "o2" },
  ],
};

test("a saved source opens as it was", () => {
  assert.deepEqual(parsePlane(JSON.parse(JSON.stringify(full))), full);
});

test("a source the server would refuse is not opened", () => {
  const with_ = (object: object) => ({ ...newPlane(), objects: [...full.objects, object] });
  for (const bad of [
    null, 5, {}, { ...full, v: 2 }, { ...full, extra: 1 }, { ...full, view: [1, 0, 0, 1] }, { ...full, objects: [null] },
    with_({ id: "o1", kind: "vline", x: 1 }),
    with_({ id: "z", kind: "segment", a: "o1", b: "o1" }),
    with_({ id: "z", kind: "segment", a: "o1", b: "missing" }),
    with_({ id: "z", kind: "graph", expr: "alert(1)" }),
    with_({ id: "z", kind: "text", x: 0, y: 0, text: "<b>" }),
    with_({ id: "z", kind: "point", x: 0, y: 0, hidden: false }),
    with_({ id: "z", kind: "__proto__" }),
  ]) assert.equal(parsePlane(bad), null, JSON.stringify(bad));
});

test("deleting a point takes what is built on it", () => {
  assert.deepEqual(removeObject(full.objects, "o2").map((o) => o.id), ["o1", "o3", "o6", "o8", "o9", "o10"]);
});

test("a point's name goes outside its angle", () => {
  const [dx, dy] = labelSide(full.objects, full.objects[0] as PlanePoint); // sides go right and up
  assert.ok(dx < 0 && dy < 0);
  assert.deepEqual(labelSide([], full.objects[0] as PlanePoint), [Math.SQRT1_2, Math.SQRT1_2]);
});

test("grid steps are 1, 2 or 5 times a power of ten", () => {
  assert.equal(tickStep(16, 640), 1);
  assert.equal(tickStep(16, 240), 2);
  assert.equal(tickStep(1.6, 640), 0.1);
});
