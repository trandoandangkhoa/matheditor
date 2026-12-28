import assert from "node:assert/strict";
import test from "node:test";
import { canSeeDepartments, managesSchool, pickOrganization } from "./organizations.ts";
import type { Organization } from "./types.ts";

const org = (name: string, over: Partial<Organization> = {}): Organization =>
  ({ id: name, name, code: name, org_type: "CENTER", status: "ACTIVE", member_status: "ACTIVE", roles: ["TEACHER"], ...over });

test("only usable organizations are offered, and a suspended first one locks nobody out", () => {
  const all = [org("c"), org("a", { member_status: "SUSPENDED" }), org("b"), org("d", { status: "SUSPENDED" })];
  assert.deepEqual(pickOrganization(all, null).usable.map((o) => o.id), ["b", "c"]);
  assert.equal(pickOrganization(all, null).chosen?.id, "b");
  assert.equal(pickOrganization(all, "c").chosen?.id, "c");
  assert.equal(pickOrganization(all, "a").chosen?.id, "b");
  assert.equal(pickOrganization([all[1]], "a").chosen, null);
});

test("menu entries follow the role and the organization type", () => {
  assert.equal(managesSchool(org("p", { org_type: "PERSONAL", roles: ["OWNER"] })), true);
  assert.equal(managesSchool(org("t")), false);
  assert.equal(canSeeDepartments(org("p", { org_type: "PERSONAL", roles: ["OWNER"] })), false);
  assert.equal(canSeeDepartments(org("t")), true);
  assert.equal(canSeeDepartments(org("ta", { roles: ["TEACHING_ASSISTANT"] })), false);
});
