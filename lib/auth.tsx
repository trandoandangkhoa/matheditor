"use client";

import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError, login, logout, onSessionEvent, refreshSession, setAccessToken, setOrganizationId, type LoginResult, type LoginStep } from "./api";
import { clearDrafts } from "./draft-store";
import { pickOrganization } from "./organizations";
import type { Me, Organization, Page } from "./types";

export type Role = "teacher" | "student" | "none";
export type Session =
  | { status: "loading" | "anonymous" | "must_change" }
  | { status: "error"; error: unknown }
  | { status: "ready"; fullName: string; organizations: Organization[]; organization: Organization | null; role: Role };

const STAFF = ["OWNER", "ORGANIZATION_ADMIN", "ACADEMIC_MANAGER", "BRANCH_MANAGER", "TEACHER", "TEACHING_ASSISTANT"];
export const roleOf = (organization: Organization | null): Role =>
  !organization ? "none" : organization.roles.some((r) => STAFF.includes(r)) ? "teacher" : organization.roles.includes("STUDENT") ? "student" : "none";
export const homeOf = (role: Role) => (role === "none" ? "/account" : `/${role}`);

// The chosen organization is not a secret; it survives a reload.
const ORG_KEY = "mp.organization";

function ready(fullName: string, all: Organization[]): Session {
  const { usable: organizations, chosen: organization } = pickOrganization(all, localStorage.getItem(ORG_KEY));
  setOrganizationId(organization?.id ?? null);
  return { status: "ready", fullName, organizations, organization, role: roleOf(organization) };
}

async function load(): Promise<Session> {
  setOrganizationId(null);
  const [me, organizations] = await Promise.all([api<Me>("me"), api<Page<Organization>>("organizations?pageSize=100")]);
  return ready(me.full_name, organizations.items);
}

type Auth = {
  session: Session;
  /** Null when signed in; otherwise the second step the account owes. */
  signIn: (body: Parameters<typeof login>[0]) => Promise<LoginStep | null>;
  /** Starts the session from a sign-in answer (after the second step). */
  complete: (result: LoginResult) => void;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
  switchOrganization: (id: string) => void;
  /** Reloads the session into an organization it may not list yet (just joined, or just changed). */
  enter: (id: string) => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);
export const useAuth = () => useContext(AuthContext)!;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session>({ status: "loading" });
  const cache = useQueryClient();

  const restore = useCallback(async (): Promise<Session> => {
    try {
      return (await refreshSession()) ? await load() : { status: "anonymous" };
    } catch (error) {
      if (error instanceof ApiError && error.code === "PASSWORD_CHANGE_REQUIRED") return { status: "must_change" };
      return { status: "error", error };
    }
  }, []);

  useEffect(() => {
    onSessionEvent((event) => {
      if (event === "signed_out") cache.clear();
      setSession({ status: event === "signed_out" ? "anonymous" : "must_change" });
    });
    restore().then(setSession);
  }, [cache, restore]);

  const complete = (result: LoginResult) => {
    setAccessToken(result.access_token);
    cache.clear();
    setSession(
      result.user.must_change_password
        ? { status: "must_change" }
        : ready(
            result.user.full_name,
            result.memberships.map((m) => ({
              id: m.organization_id, name: m.organization_name, code: m.organization_slug, org_type: m.org_type,
              status: m.organization_status, member_status: m.member_status, roles: m.roles,
            })),
          ),
    );
  };

  const auth: Auth = {
    session,
    signIn: async (body) => {
      const result = await login(body);
      if (!("access_token" in result)) return result;
      complete(result);
      return null;
    },
    complete,
    signOut: async () => {
      await logout();
      // The computer may be shared: unsaved questions and their answers do not stay on it.
      clearDrafts(localStorage);
      setAccessToken(null);
      setOrganizationId(null);
      cache.clear();
      setSession({ status: "anonymous" });
    },
    reload: async () => {
      setSession({ status: "loading" });
      setSession(await restore());
    },
    switchOrganization: (id) => {
      if (session.status !== "ready") return;
      localStorage.setItem(ORG_KEY, id);
      cache.clear();
      setSession(ready(session.fullName, session.organizations));
    },
    enter: async (id) => {
      localStorage.setItem(ORG_KEY, id);
      cache.clear();
      await auth.reload();
    },
  };

  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}
