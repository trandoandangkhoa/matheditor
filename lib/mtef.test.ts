import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { equationObject, mtefToMathml } from "./mtef.ts";
import { emptyReport, readFormula } from "./office-math.ts";

/** An object saved by MathType 7 itself: "x" between round brackets. Deflated to keep it short. */
const SAVED = "u3Be8MHCjVIPGdCAHQMzw7//nAxsSGKMUAwGAgwMTFD+v////8OE/4+CIQX+AvE/JDwKRhYIYsgHwhIGBQZXhjwgXcRQiV4U4AViDKzwPA8qC5jPMYHFD0Ck3ZDVOjhwaa6cdpeRGchugBYkrgyFDKUMiUCbM4HuyAO6ww/KK2NIJcJ+BQYmRiakcodYd/+A0owMzkB7cxkKGPwZkhiyiNUOB0LAUhA5PInRwwLEmSTbhBuQaj8yAEUDKPxAcQLK/6xQehSMDCADjn/7w3eg6eGIUjNz7GpjxiUM5uysjAzsHC7BviHmDAzC4Zl5jjk5TonFmcnO+SmpAYnpqcUMgqwhmbmpxQp+qeUKQfm5iXkMgszBlblJ+TlAKef80qLM1CKQJIMgi2+IgmtFSVEiMMdwKOq79rvoOwZ8EeB3j3cM+CQvB2SL8jsyfHH9ovql3ykeyBLgdwZR/a5ftOI9vvSDRRyAdL0HkOGoFe8S7/oFhBz5eRiBqZiRCQiAPmFkZASmZUZQHuMCs0AcJobmCpA3p2mACE3U9P/vPzMXJA+hl11iQMI3sSQjpLIgVcFcz0DBtbA0sSQzP4+BB1nG1Y2BH8iHSeqBQsyE4YvlpkKycjN9AQA=";

const HEAD = [5, 1, 0, 7, 0, ...Buffer.from("DSMT7\0"), 0];
const ch = (c: string, face = 3, marks: number[] = []) => [2, marks.length ? 1 : 0, 128 + face, c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8, ...(marks.length ? [...marks.flatMap((m) => [6, 0, m]), 0] : [])];
const line = (...xs: number[][]) => [1, 0, ...xs.flat(), 0];
const NONE = [1, 1];
const frame = (selector: number, variation: number, ...slots: number[][]) => [3, 0, selector, ...(variation > 127 ? [(variation & 127) | 128, variation >> 7] : [variation]), 0, ...slots.flat(), 0];
const x = ch("x"), a = ch("a"), b = ch("b"), two = ch("2", 8), equal = ch("=", 6);

function latex(bytes: number[]) {
  const read = mtefToMathml(new Uint8Array(bytes));
  assert.ok(read, "readable");
  const formula = readFormula(read.mathml, false, emptyReport());
  return ("latex" in formula ? formula.latex : `TEXT ${formula.text}`) + (read.doubtful ? " ?" : "");
}
const v5 = (...items: number[][]) => latex([...HEAD, ...line(...items), 0]);

test("an object as MathType saves it", () => {
  const read = equationObject(new Uint8Array(inflateRawSync(Buffer.from(SAVED, "base64"))));
  assert.deepEqual(readFormula(read!.mathml, false, emptyReport()), { latex: "(x)" });
});

test("frames of MathType, slots in the order of its own translators", () => {
  const big = (sign: string, selector: number, how: number) => frame(selector, how, line(x), line(a), line(b), ch(sign, 22));
  for (const [made, wanted] of [
    [v5(frame(11, 0, line(ch("−", 6), b, ch("±", 6), frame(10, 0, line(b, frame(28, 0, NONE, line(two)), ch("−", 6), ch("4", 8), a, ch("c")), NONE)), line(two, a))), "\\frac{-b\\pm \\sqrt{b^{2}-4ac}}{2a}"],
    [v5(frame(10, 1, line(x), line(ch("3", 8)))), "\\sqrt[3]{x}"],
    [v5(big("∫", 15, 0x31)), "\\int_{a}^{b}x"],
    [v5(big("∑", 16, 0x70)), "\\sum_{a}^{b}x"],
    [v5(frame(23, 0x10, line(ch("l", 2), ch("i", 2), ch("m", 2)), line(x, ch("→", 6), ch("0", 8)), NONE), a), "\\lim_{x\\to 0}a"],
    [v5(x, frame(29, 0, line(a), line(b))), "x_{a}^{b}"],
    [v5(frame(14, 0x2c, line(a), line(b), ch("→", 22))), "\\xrightarrow[b]{a}"],
    [v5(frame(31, 2, line(a, b), ch("→", 22))), "\\overrightarrow{ab}"],
    [v5(frame(8, 3, line(x), ch("⟦", 22), ch("⟧", 22))), "\\llbracket x\\rrbracket"],
    [v5(frame(9, 0x32, line(a, ch(";", 3), b), ch("[", 22), ch("]", 22))), "[a;b]"],
    [v5(frame(2, 1, line([4, 0, 1, 0, ...line(x, equal, two), ...line(a, equal, b), 0]), ch("{", 22))), "\\begin{cases}x=2\\\\a=b\\end{cases}"],
    [v5([5, 0, 0, 2, 0, 2, 2, 0, 0, ...line(x), ...line(a), ...line(b), ...line(two), 0]), "\\begin{matrix}x&a\\\\b&2\\end{matrix}"],
  ]) assert.equal(made, wanted);
});

test("signs: marks, words, spaces, alphabets, decimals", () => {
  assert.equal(v5(ch("x", 3, [17]), ch("y", 3, [5])), "\\overline{x}y'");
  assert.equal(v5(ch("n", 1), ch("ế", 1), ch("u", 1), ch(" ", 1), x), "\\text{nếu}\\ x");
  assert.equal(v5(ch("s", 2), ch("i", 2), ch("n", 2), x), "\\sin x");
  assert.equal(v5(x, ch("\uef05", 24), ch("∈", 6), ch("\uf091", 11)), "x\\quad \\in \\mathbb{R}");
  assert.equal(v5(ch("1", 8), ch(",", 3), ch("5", 8)), "1{,}5");
  // Unknown private signs are never dropped in silence.
  assert.equal(v5(x, ch("\ueb12", 24)), "x ?");
});

test("Equation Editor 3 counts its frames in another way", () => {
  const c = (sign: string, face = 3) => [0x02, 128 + face, sign.charCodeAt(0) & 255, sign.charCodeAt(0) >> 8];
  const l = (...xs: number[][]) => [0x01, ...xs.flat(), 0];
  const f = (selector: number, variation: number, ...slots: number[][]) => [0x03, selector, variation, 0, ...slots.flat(), 0];
  const v3 = (...items: number[][]) => latex([3, 1, 1, 3, 0, ...l(...items), 0]);
  assert.equal(v3(f(14, 0, l(c("a")), l(c("b")))), "\\frac{a}{b}");
  assert.equal(v3(f(1, 0, l(c("x")), c("(", 22), c(")", 22))), "(x)");
  assert.equal(v3(f(2, 1, l(c("x")), c("{", 22))), "\\left\\{x\\right.");
  assert.equal(v3(c("x"), f(15, 0, [0x11], l(c("2", 8)))), "x^{2}");
  assert.equal(v3(f(29, 1, l(c("x")), l(c("a")), l(c("b")), c("∑", 22))), "\\sum_{a}^{b}x");
  assert.equal(v3(f(47, 1, l(c("a"), c("b")))), "\\overrightarrow{ab}");
  // A sign of an explicit Symbol font, by its place in that font.
  assert.equal(v3([0x08, 3, 0, ...Buffer.from("Symbol\0")], [0x02, 125, 0x61, 0xf0]), "\\alpha");
});

test("broken data is refused, never thrown at the page", () => {
  const whole = [...HEAD, ...line(frame(11, 0, line(x), line(a))), 0];
  for (let n = 0; n < whole.length; n++) assert.doesNotThrow(() => mtefToMathml(new Uint8Array(whole.slice(0, n))));
  assert.equal(mtefToMathml(new Uint8Array([9, 9, 9])), null);
  assert.equal(mtefToMathml(new Uint8Array([...HEAD, ...Array(1000).fill([1, 0]).flat()])), null);
  const ole = inflateRawSync(Buffer.from(SAVED, "base64"));
  let seed = 7;
  for (let round = 0; round < 300; round++) {
    const copy = new Uint8Array(ole);
    for (let k = 0; k < 12; k++) copy[(seed = (seed * 48271) % 2147483647) % copy.length] = seed & 255;
    assert.doesNotThrow(() => equationObject(copy));
  }
});