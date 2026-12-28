import assert from "node:assert/strict";
import test from "node:test";
import { plainAnswer, splitMath } from "./math.ts";

test("splits inline and block math from text", () => {
  assert.deepEqual(splitMath("Cho $x^2$ và $$\\int_0^1 x$$ nhé"), [
    { math: false, block: false, value: "Cho " },
    { math: true, block: false, value: "x^2" },
    { math: false, block: false, value: " và " },
    { math: true, block: true, value: "\\int_0^1 x" },
    { math: false, block: false, value: " nhé" },
  ]);
  assert.deepEqual(splitMath("\\(a\\) \\[b\\]").filter((s) => s.math).map((s) => s.block), [false, true]);
});

test("leaves money, lone dollars and markup as plain text", () => {
  assert.deepEqual(splitMath("Giá 5\\$ và <img src=x>"), [{ math: false, block: false, value: "Giá 5$ và <img src=x>" }]);
  assert.deepEqual(splitMath("chỉ có $ một"), [{ math: false, block: false, value: "chỉ có $ một" }]);
});

test("a numeric fraction is sent the way answer keys are written, anything else unchanged", () => {
  assert.equal(plainAnswer("(2)/(3)"), "2/3");
  assert.equal(plainAnswer("-(1)/(2)"), "-1/2");
  assert.equal(plainAnswer("(x+1)/(2)"), "(x+1)/(2)");
  assert.equal(plainAnswer("f(2)"), "f(2)");
});
