import assert from "node:assert/strict";
import test from "node:test";
import { acceptedAnswers } from "./answers.ts";

test("a typed tolerance is sent as a number, and only for numbers", () => {
  assert.deepEqual(
    acceptedAnswers([
      { value: " 3,5 ", match: "NUMERIC", tolerance: "0,05" },
      { value: "2", match: "NUMERIC", tolerance: 0.5 },
      { value: "x", match: "NORMALIZED_TEXT", tolerance: "1" },
      { value: "  ", match: "NUMERIC", tolerance: "1" },
    ]),
    [{ value: "3,5", match: "NUMERIC", tolerance: 0.05 }, { value: "2", match: "NUMERIC", tolerance: 0.5 }, { value: "x", match: "NORMALIZED_TEXT" }],
  );
});
