/* Same-origin JSON client. Cookies (anonymous owner id, or the SaaS access/refresh pair) are
 * HttpOnly and travel automatically. In SaaS mode a 401 triggers one silent refresh and a retry. */

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

type Opts = { method?: string; body?: unknown; headers?: Record<string, string>; raw?: boolean; signal?: AbortSignal };

let refreshing: Promise<boolean> | null = null;
let authMode = false;
export function setAuthMode(on: boolean) {
  authMode = on;
}

async function tryRefresh(): Promise<boolean> {
  if (!refreshing) {
    refreshing = fetch("/api/auth/refresh", { method: "POST", credentials: "include" })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => setTimeout(() => (refreshing = null), 0));
  }
  return refreshing;
}

function messageOf(data: any, fallback: string): string {
  const d = data?.detail;
  if (Array.isArray(d)) return d.map((x: any) => x?.msg || String(x)).join("; ");
  if (typeof d === "string" && d) return d;
  return fallback;
}

export async function api<T = any>(path: string, opts: Opts = {}, retried = false): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json", ...(opts.headers || {}) };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method || "GET",
      headers,
      credentials: "include",
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    throw new ApiError("Can't reach the RepoPilot server. Check your connection.", 0);
  }
  if (res.status === 401 && authMode && !retried && !path.startsWith("/api/auth/")) {
    if (await tryRefresh()) return api<T>(path, opts, true);
    window.dispatchEvent(new CustomEvent("rp:signed-out"));
  }
  if (opts.raw) {
    if (!res.ok) throw new ApiError(messageOf(await res.json().catch(() => ({})), res.statusText), res.status);
    return res as unknown as T;
  }
  if (res.status === 204) return null as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(messageOf(data, res.statusText || "Request failed"), res.status, data);
  return data as T;
}

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
