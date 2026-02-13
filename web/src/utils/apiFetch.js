// Small fetch wrapper that automatically attaches x-workspace-id (Phase2)
// - Does NOT assume browser APIs during SSR.
import localizeErrorMessageJa from "@/utils/localizeErrorMessageJa";

export function getStoredWorkspaceId() {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem("ulka.workspaceId");
    if (!raw) return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return null;
    return Math.floor(n);
  } catch {
    return null;
  }
}

export function setStoredWorkspaceId(workspaceId) {
  try {
    if (typeof window === "undefined") return;
    const n = Number(workspaceId);
    if (!Number.isFinite(n) || n <= 0) {
      window.localStorage.removeItem("ulka.workspaceId");
      return;
    }
    window.localStorage.setItem("ulka.workspaceId", String(Math.floor(n)));
  } catch {
    // ignore
  }
}

export default async function apiFetch(input, init = {}) {
  const workspaceId = getStoredWorkspaceId();

  const headers = new Headers(init.headers || {});
  if (workspaceId) {
    headers.set("x-workspace-id", String(workspaceId));
  }

  // Keep cookies for the future getToken() migration
  const nextInit = {
    ...init,
    headers,
    credentials: init.credentials || "include",
  };

  const res = await fetch(input, nextInit);

  // If strict workspace guard rejects, clear the stored workspaceId to avoid repeat failures.
  // We intentionally do not auto-retry here (avoid double-writes). UI can prompt re-select.
  try {
    if (typeof window !== "undefined" && res.status === 403) {
      const clone = res.clone();
      const json = await clone.json().catch(() => null);
      const code = json?.error?.code ? String(json.error.code) : null;
      if (code === "WORKSPACE_CONTEXT_INVALID") {
        setStoredWorkspaceId(null);
      }
    }
  } catch {
    // ignore
  }

  return res;
}

/**
 * ✅ NEW: JSON-focused fetch wrapper with unified error handling
 *
 * - Automatically extracts error messages from API responses
 * - Throws Error with human-readable message (never [object Object])
 * - Attaches error.code, error.extra, error.httpStatus for debugging
 *
 * Usage:
 *   const data = await apiFetchJson('/api/creators', { method: 'POST', body: ... });
 *   // On error: throws Error with message = json.error.message ?? json.message ?? HTTP status
 */
export async function apiFetchJson(input, init = {}) {
  const workspaceId = getStoredWorkspaceId();

  const headers = new Headers(init.headers || {});
  if (workspaceId) {
    headers.set("x-workspace-id", String(workspaceId));
  }

  const nextInit = {
    ...init,
    headers,
    credentials: init.credentials || "include",
  };

  const res = await fetch(input, nextInit);

  // Try to parse JSON first, fallback to text
  let json = null;
  let text = "";
  try {
    json = await res.clone().json();
  } catch {
    try {
      text = await res.text();
    } catch {
      // ignore
    }
  }

  // Handle WORKSPACE_CONTEXT_INVALID (same as apiFetch)
  try {
    if (typeof window !== "undefined" && res.status === 403) {
      const code = json?.error?.code ? String(json.error.code) : null;
      if (code === "WORKSPACE_CONTEXT_INVALID") {
        setStoredWorkspaceId(null);
      }
    }
  } catch {
    // ignore
  }

  // Check for errors
  const isSuccessFalse = json && json.success === false;
  if (!res.ok || isSuccessFalse) {
    // ✅ Extract human-readable message with priority fallback
    const msg =
      json?.error?.message ??
      json?.message ??
      (text && text.trim()) ??
      `Request failed (HTTP ${res.status})`;

    const localized =
      localizeErrorMessageJa(msg, { fallbackGeneric: true }) ||
      "処理に失敗しました。しばらくしてから再度お試しください。";

    const err = new Error(String(localized));
    err.code = json?.error?.code ?? null;
    err.extra = json?.error?.extra ?? null;
    err.httpStatus = res.status;
    throw err;
  }

  return json;
}
