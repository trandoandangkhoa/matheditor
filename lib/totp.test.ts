import assert from "node:assert/strict";
import test from "node:test";
import { detailedMessage, digitsOnly, groupSecret, recoveryFile, waitText } from "./totp.ts";

test("codes are typed with spaces, secrets are shown in groups", () => {
  assert.equal(digitsOnly(" 123 456 "), "123456");
  assert.equal(groupSecret("ABCDEFGHIJ"), "ABCD EFGH IJ");
  assert.equal(recoveryFile(["aaaa-bbbb", "cccc-dddd"]).split("\n").slice(3, 5).join(), "aaaa-bbbb,cccc-dddd");
});

test("wait time is in seconds under a minute, then in whole minutes rounded up", () => {
  assert.equal(waitText(59), "59 giây");
  assert.equal(waitText(60), "1 phút");
  assert.equal(waitText(61), "2 phút");
});

test("attempts left and lock wait come from the problem body", () => {
  assert.match(detailedMessage({ code: "TOTP_INVALID", body: { attempts_remaining: 3 } })!, /Còn 3 lần thử/);
  assert.match(detailedMessage({ code: "TOTP_INVALID", body: { attempts_remaining: 0 } })!, /tạm khóa/);
  assert.match(detailedMessage({ code: "ACCOUNT_LOCKED", body: { retry_after: 900 } })!, /15 phút/);
  assert.equal(detailedMessage({ code: "ACCOUNT_LOCKED", body: {} }), null);
  assert.equal(detailedMessage({ code: "FORBIDDEN", body: {} }), null);
});
