import assert from "node:assert/strict";
import test from "node:test";
import { isBlank, withoutUrls, type Block } from "./blocks.ts";

test("a field of spaces and line breaks is not filled in", () => {
  assert.equal(isBlank([]), true);
  assert.equal(isBlank([{ type: "text", segments: [{ t: "text", v: "  \n " }] }]), true);
  assert.equal(isBlank([{ type: "text", segments: [{ t: "math", latex: "x" }] }]), false);
  assert.equal(isBlank([{ type: "math_block", latex: "x" }]), false);
  assert.equal(isBlank([{ type: "table", header: [[]], rows: [[[]]] }]), true);
  assert.equal(isBlank([{ type: "table", rows: [[[], [{ t: "text", v: "1" }]]] }]), false);
});

test("carried-over parts are sent without URLs", () => {
  const picture = (more: object = {}): Block => ({ type: "image", file_id: "a", alt: "Hình a", ...more });
  assert.deepEqual(withoutUrls({ reference_solution_blocks: [picture({ url: "u", url_expires_at: "t" })], url: "kept" }),
    { reference_solution_blocks: [picture()], url: "kept" });
});
