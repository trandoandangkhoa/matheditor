// Browser side of the BFF. The access token lives in this module's memory only.
import type { TotpProof, TotpSecret } from "./types";

export type FieldError = { field: string; code: string; message?: string };

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public errors: FieldError[] = [],
    public traceId?: string,
    /** The whole problem body: some codes carry extra fields (saved_revision, attempt_id, opens_at...). */
    public body: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

let accessToken: string | null = null;
let organizationId: string | null = null;
let listener: (event: "signed_out" | "password_change_required") => void = () => {};

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};
export const setOrganizationId = (id: string | null) => {
  organizationId = id;
};
export const onSessionEvent = (handler: typeof listener) => {
  listener = handler;
};

async function toError(response: Response) {
  let body: { code?: string; errors?: FieldError[]; trace_id?: string } = {};
  try {
    body = await response.json();
  } catch {
    // Not JSON (a gateway page, an empty body): the status is all we have.
  }
  const code = body.code ?? (response.status === 429 ? "RATE_LIMITED" : "INTERNAL_ERROR");
  const retry = Number(response.headers.get("retry-after"));
  return new ApiError(response.status, code, body.errors, body.trace_id, retry > 0 ? { ...body, retry_after: retry } : body);
}

async function send(url: string, init: RequestInit) {
  try {
    return await fetch(url, init);
  } catch {
    throw new ApiError(0, "NETWORK");
  }
}

let refreshing: Promise<boolean> | null = null;

/**
 * True when a new access token was obtained, false when the session is over. Throws on anything else,
 * so that a rate limit or an outage never signs the user out. Refresh tokens rotate and reuse revokes
 * the whole family, so there is one refresh at a time, across tabs too.
 */
export function refreshSession(): Promise<boolean> {
  const run = async () => {
    const response = await send("/api/auth/refresh", { method: "POST" });
    if (response.status === 401) {
      // Read the body: an unread one leaves the request open in the browser.
      await response.text();
      accessToken = null;
      return false;
    }
    if (!response.ok) throw await toError(response);
    accessToken = (await response.json()).access_token;
    return true;
  };
  refreshing ??= (navigator.locks ? navigator.locks.request("mp-refresh", run) : run()).finally(() => {
    refreshing = null;
  }) as Promise<boolean>;
  return refreshing;
}

export type Options = {
  method?: string; body?: unknown; version?: number | string; signal?: AbortSignal;
  idempotencyKey?: string; attemptSession?: string; keepalive?: boolean;
  /** The answer is a file, not JSON. */
  blob?: boolean;
};

/** Calls /api/v1/{path} through the BFF, refreshing once on an expired access token. */
export async function api<T = void>(path: string, options: Options = {}): Promise<T> {
  const call = () => {
    const headers: Record<string, string> = {};
    if (accessToken) headers.authorization = `Bearer ${accessToken}`;
    if (organizationId) headers["x-organization-id"] = organizationId;
    if (options.body !== undefined) headers["content-type"] = "application/json";
    if (options.version !== undefined) headers["if-match"] = `"${options.version}"`;
    if (options.idempotencyKey) headers["idempotency-key"] = options.idempotencyKey;
    if (options.attemptSession) headers["x-attempt-session"] = options.attemptSession;
    // Its answer can carry a refresh token, so it has its own BFF route.
    return send(path === "auth/totp/verify-enroll" ? `/api/${path}` : `/api/v1/${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
      keepalive: options.keepalive,
    });
  };

  let response = await call();
  if (!response.ok) {
    let error = await toError(response);
    if (error.status === 401 && error.code === "UNAUTHENTICATED") {
      if (!(await refreshSession())) {
        listener("signed_out");
        throw error;
      }
      response = await call();
      if (!response.ok) error = await toError(response);
    }
    if (!response.ok) {
      if (error.code === "PASSWORD_CHANGE_REQUIRED") listener("password_change_required");
      throw error;
    }
  }
  if (options.blob) return (await response.blob()) as T;
  return (response.status === 204 || response.headers.get("content-length") === "0" ? undefined : await response.json()) as T;
}

export type LoginResult = {
  access_token: string;
  user: { id: string; full_name: string; must_change_password: boolean };
  memberships: {
    organization_id: string; organization_name: string; organization_slug: string;
    org_type: string; organization_status: string; member_status: string; roles: string[];
  }[];
};
/** The password was right, but a second step is owed before there is a session. */
export type LoginStep = { mfa_required: true; mfa_token: string } | { enrollment_required: true; enrollment_token: string };

/** A sign-in call. No refresh-and-retry: here 401 means the step token is dead. */
async function post<T>(url: string, body?: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await send(url, { method: "POST", headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!response.ok) throw await toError(response);
  return response.json();
}

export const login = (body: { identifier: string; password: string; organization_slug?: string }) =>
  post<LoginResult | LoginStep>("/api/auth/login", body);
export const totpChallenge = (mfaToken: string, proof: TotpProof) =>
  post<LoginResult>("/api/auth/totp/challenge", { mfa_token: mfaToken, ...proof });
export const enrollWithToken = (enrollmentToken: string) => post<TotpSecret>("/api/v1/auth/totp/enroll", undefined, enrollmentToken);
export const verifyWithToken = (enrollmentToken: string, code: string) =>
  post<LoginResult & { recovery_codes: string[] }>("/api/auth/totp/verify-enroll", { code }, enrollmentToken);

export async function logout() {
  // A fresh token lets the API revoke the session; the cookie is cleared even if that fails.
  await refreshSession().catch(() => false);
  const response = await send("/api/auth/logout", { method: "POST", headers: accessToken ? { authorization: `Bearer ${accessToken}` } : {} });
  if (!response.ok) throw await toError(response);
  accessToken = null;
}

export function query(params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
}
