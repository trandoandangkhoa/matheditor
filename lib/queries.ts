"use client";

import { useQuery } from "@tanstack/react-query";
import { api, ApiError, query } from "./api";
import { useAuth } from "./auth";
import type { GradeLevel, Me, Member, Page, SchoolYear } from "./types";

export const useSchoolYears = () =>
  useQuery({ queryKey: ["school-years"], queryFn: () => api<Page<SchoolYear>>("school-years?pageSize=100") });

/**
 * Design 10.12. An API without the academic catalogue answers 404: that is an empty list, and the grade
 * fields are hidden. Any other failure stays an error. A query in error refetches on each new mount, so a
 * component must not wait for this and then mount a child that calls it again.
 */
export const useGradeLevels = () =>
  useQuery({
    queryKey: ["grade-levels"],
    queryFn: () =>
      api<GradeLevel[]>("subjects/grade-levels").catch((error): GradeLevel[] => {
        if (error instanceof ApiError && error.status === 404) return [];
        throw error;
      }),
    staleTime: 5 * 60_000,
  });

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api<Me>("me") });

/** Every page of the member list: a picker must not silently stop at the first one. */
export async function allMembers(filter: { status?: string; role_code?: string }) {
  const items: Member[] = [];
  for (let page = 1; ; page++) {
    const next = await api<Page<Member>>(`users${query({ ...filter, page, pageSize: 100 })}`);
    items.push(...next.items);
    if (!next.items.length || items.length >= next.totalCount) return items;
  }
}

/**
 * A branch manager (and nothing wider) has to name their branch when creating. The session does not carry it,
 * so it is read from their own member row. With no branch or several there is nothing to guess from.
 */
export function useOwnBranch(): { pending: boolean; branchId?: string; problem?: string; error?: unknown } {
  const { session } = useAuth();
  const roles = session.status === "ready" ? (session.organization?.roles ?? []) : [];
  const limited = roles.includes("BRANCH_MANAGER") && !roles.includes("OWNER") && !roles.includes("ORGANIZATION_ADMIN");
  const me = useMe();
  const found = useQuery({
    queryKey: ["own-branch", me.data?.id],
    enabled: limited && !!me.data,
    queryFn: async () => {
      const own = (await allMembers({ status: "ACTIVE", role_code: "BRANCH_MANAGER" })).find((m) => m.user_id === me.data!.id);
      return [...new Set(own?.roles.flatMap((r) => (r.role_code === "BRANCH_MANAGER" && r.branch_id ? [r.branch_id] : [])))];
    },
  });
  if (!limited) return { pending: false };
  if (!found.data) return { pending: !(me.error || found.error), error: me.error ?? found.error };
  if (found.data.length !== 1)
    return { pending: false, problem: "Không xác định được cơ sở bạn phụ trách. Hãy nhờ quản trị trường thực hiện việc này." };
  return { pending: false, branchId: found.data[0] };
}
