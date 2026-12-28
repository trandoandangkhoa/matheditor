// Which organizations can be used, and who gets which menu entry. Display hints only: the API decides.
import type { Organization } from "./types";

/** Usable = both the organization and the membership are active. By name, so sign-in and reload agree. */
export function pickOrganization(all: Organization[], stored: string | null) {
  const usable = all.filter((o) => o.status === "ACTIVE" && o.member_status === "ACTIVE").sort((a, b) => a.name.localeCompare(b.name, "vi"));
  return { usable, chosen: usable.find((o) => o.id === stored) ?? usable[0] ?? null };
}

const MANAGERS = ["OWNER", "ORGANIZATION_ADMIN", "BRANCH_MANAGER"];
const has = (organization: Organization | null, roles: string[]) => !!organization?.roles.some((r) => roles.includes(r));

/** Also who creates departments. */
export const managesSchool = (organization: Organization | null) => has(organization, MANAGERS);
export const canSeeDepartments = (organization: Organization | null) =>
  organization?.org_type !== "PERSONAL" && has(organization, [...MANAGERS, "ACADEMIC_MANAGER", "TEACHER"]);
