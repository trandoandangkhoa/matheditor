import assert from "node:assert/strict";
import test from "node:test";
import { date } from "./labels.ts";

test("timestamps use the local day, pure dates do not move", () => {
  process.env.TZ = "Asia/Ho_Chi_Minh";
  assert.equal(date("2026-12-26T18:08:00.000Z"), "27/12/2026");
  assert.equal(date("2026-12-26"), "26/12/2026");
  assert.equal(date(null), "—");
});
