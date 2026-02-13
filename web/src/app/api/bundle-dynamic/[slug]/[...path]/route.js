// Workaround router for production where /api/* is falling back to bundle-dynamic.
//
// IMPORTANT:
// - Do NOT delegate via fetch('/api/...') (would loop)
// - Delegate by importing the existing route handlers and calling them directly.

import {
  GET as workspacesGET,
  POST as workspacesPOST,
} from "../../../workspaces/route.js";
import { POST as searchInfluencersPOST } from "../../../search-influencers/route.js";

const DIAG_HEADER_VALUE = "bundle-dynamic-v1";

function diagJson(data, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set("x-diag", DIAG_HEADER_VALUE);
  return Response.json(data, { ...init, headers });
}

function withDiag(res) {
  if (!res) return res;
  const headers = new Headers(res.headers || {});
  headers.set("x-diag", DIAG_HEADER_VALUE);

  // Re-wrap so we can safely add the header even if the original Response is immutable.
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

function jsonError(status, code, message) {
  return diagJson(
    {
      success: false,
      error: { code, message },
    },
    { status },
  );
}

function getPathArray(ctx) {
  const raw = ctx?.params?.path;
  return Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
}

function getParts(ctx) {
  const slugRaw = ctx?.params?.slug;
  const slug = typeof slugRaw === "string" ? slugRaw : null;

  const rest = getPathArray(ctx);

  const parts = [slug, ...rest].filter(
    (p) => typeof p === "string" && p.length,
  );
  return parts;
}

function matchKey(ctx) {
  const parts = getParts(ctx);
  if (parts.length === 0) return "";
  return parts.join("/");
}

async function delegate(request, ctx, method) {
  const key = matchKey(ctx);

  // DEBUG (1): prove whether this user-land handler is actually being hit in prod
  console.log("[bundle-dynamic delegate]", {
    method,
    key,
    slug: ctx?.params?.slug,
    path: ctx?.params?.path,
  });

  let res = null;

  // Minimal delegation targets (as agreed)
  if (key === "workspaces") {
    if (method === "GET") res = await workspacesGET(request, ctx);
    else if (method === "POST") res = await workspacesPOST(request, ctx);
    else return jsonError(405, "METHOD_NOT_ALLOWED", "未対応メソッドです。");
  } else if (key === "search-influencers") {
    if (method === "POST") res = await searchInfluencersPOST(request, ctx);
    else return jsonError(405, "METHOD_NOT_ALLOWED", "未対応メソッドです。");
  } else {
    // ❌ null禁止：未知ルートは必ず 404 JSON
    return jsonError(404, "NOT_FOUND", "Not Found");
  }

  // DEBUG (2): prove delegation actually returned a Response-like object
  const ok = !!res && typeof res === "object";
  console.log("[bundle-dynamic delegate result]", {
    key,
    method,
    hasResponse: ok,
    status: res?.status,
  });

  if (!res) {
    // If we ever see this, something went very wrong (should never return null)
    throw new Error(
      `bundle-dynamic delegate returned null/undefined for ${method} ${key}`,
    );
  }

  return withDiag(res);
}

export async function GET(request, ctx) {
  const slug = ctx?.params?.slug;
  const path = getPathArray(ctx);

  // ✅ 診断：絶対 null を返さない
  if (path[0] === "__ping") {
    return diagJson({
      ok: true,
      where: "bundle-dynamic",
      method: "GET",
      slug,
      path,
    });
  }

  return delegate(request, ctx, "GET");
}

export async function POST(request, ctx) {
  const slug = ctx?.params?.slug;
  const path = getPathArray(ctx);

  // ✅ 診断：絶対 null を返さない
  if (path[0] === "__ping") {
    return diagJson({
      ok: true,
      where: "bundle-dynamic",
      method: "POST",
      slug,
      path,
    });
  }

  return delegate(request, ctx, "POST");
}

// Explicitly return JSON (not HTML) for unsupported methods.
export async function PUT(request, ctx) {
  return delegate(request, ctx, "PUT");
}

export async function PATCH(request, ctx) {
  return delegate(request, ctx, "PATCH");
}

export async function DELETE(request, ctx) {
  return delegate(request, ctx, "DELETE");
}

export async function OPTIONS(request, ctx) {
  return delegate(request, ctx, "OPTIONS");
}
