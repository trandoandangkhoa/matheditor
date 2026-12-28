import assert from "node:assert/strict";
import test from "node:test";
import {
  addStop, BOTTOM, contradictions, derivative, describe, flip, isComplete, layout, parseVariation, removeStop, SAMPLES,
  setStop, TOP, toSource, type Variation,
} from "./variation.ts";

const [cubic, rational, quartic] = SAMPLES.map((s) => s.make);
const directions = (v: Variation) => layout(v).arrows.map((a) => (a.to[1] < a.from[1] ? "+" : "-"));
const levels = (v: Variation) => layout(v).values.map((p) => [p.text, p.y]);

test("arrows follow the signs of the three samples, also after a flip", () => {
  for (const make of [cubic, rational, quartic]) {
    assert.deepEqual(directions(make()), make().signs);
    assert.deepEqual(directions(flip(make(), 0)), flip(make(), 0).signs);
    assert.ok(layout(make()).arrows.every((a) => a.to[0] > a.from[0]));
    assert.deepEqual(contradictions(make()), []);
  }
});

test("values sit at the level the signs lead to", () => {
  assert.deepEqual(levels(cubic()), [["−∞", BOTTOM], ["4", TOP], ["0", BOTTOM], ["+∞", TOP]]);
  // On each side of the gap the levels start over.
  assert.deepEqual(levels(rational()), [["2", BOTTOM], ["+∞", TOP], ["−∞", BOTTOM], ["2", TOP]]);
  assert.match(layout(rational()).bars, /^M/);
  assert.deepEqual(levels(quartic()).map((p) => p[1]), [TOP, BOTTOM, TOP, BOTTOM, TOP]);
});

test("eight stops with gaps and long values still leave room for every arrow", () => {
  let v = rational();
  while (v.stops.length < 8) v = addStop(v, 1);
  v.stops.forEach((_, i) => {
    v = setStop(v, i, { x: "12345678901234567890", y: "12345678901234567890", ...(i > 0 && i < 7 ? { at: "undefined", y2: "12345678901234567890" } : {}) });
  });
  const picture = layout(v);
  assert.ok(picture.arrows.every((a) => a.to[0] - a.from[0] >= 30));
});

test("adding and removing a stop", () => {
  const more = addStop(cubic(), 1);
  assert.deepEqual(more.signs, ["+", "-", "-", "+"]);
  assert.equal(more.stops.length, 5);
  assert.equal(isComplete(more), false); // the new one has to be filled in
  assert.deepEqual(removeStop(more, 2), cubic());
  const first = removeStop(rational(), 0);
  assert.deepEqual(first.stops[0], { x: "-1", at: "none", y: "+∞" });
  assert.deepEqual(removeStop(cubic(), 3).signs, ["+", "-"]);
  assert.equal(setStop(rational(), 1, { at: "zero" }).stops[1].y2, undefined);
});

test("typed values that contradict a sign are pointed out, words are left alone", () => {
  assert.equal(contradictions(setStop(cubic(), 1, { y: "-2" })).length, 1); // -∞ up to -2 is fine, -2 "down" to 0 is not
  assert.equal(contradictions(setStop(cubic(), 1, { y: "−2,5" })).length, 1);
  assert.equal(contradictions(flip(rational(), 0)).length, 1);
  assert.deepEqual(contradictions(setStop(cubic(), 1, { y: "1/2" })), []);
  assert.deepEqual(contradictions(setStop(cubic(), 1, { y: "a" })), []);
});

test("names and description", () => {
  assert.equal(derivative("y"), "y′");
  assert.equal(derivative("f(x)"), "f′(x)");
  assert.match(describe(rational()), /không xác định tại x = −1/);
});

test("sources", () => {
  for (const { make } of SAMPLES) assert.deepEqual(parseVariation(JSON.parse(JSON.stringify(toSource(make())))), make());
  const good = toSource(rational());
  const [a, b, c] = good.stops;
  const bad: unknown[] = [
    null, { ...good, kind: "solid" }, { ...good, v: 2 }, { ...good, more: 1 }, { ...good, signs: ["+"] }, { ...good, signs: ["+", "−"] },
    { ...good, stops: [a] }, { ...good, variable: "" }, { ...good, function: "a<b" },
    { ...good, stops: [a, { ...b, y2: undefined }, c] }, { ...good, stops: [{ ...a, y2: "1" }, b, c] },
    { ...good, stops: [{ ...a, at: "undefined", y2: "1" }, b, c] }, { ...good, stops: [a, { ...b, at: "k" }, c] },
  ];
  for (const source of bad) assert.equal(parseVariation(source), null, JSON.stringify(source));
});
