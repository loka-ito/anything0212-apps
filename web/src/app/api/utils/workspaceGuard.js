import sql from "@/app/api/utils/sql";
import { auth } from "@/auth";
import { requireEmailVerified } from "./emailVerifiedGuard.js";

function jsonError(status, code, message, extra = null) {
  return Response.json(
    {
      success: false,
      error: {
        code,
        message,
        ...(extra && typeof extra === "object" ? { extra } : {}),
      },
    },
    { status },
  );
}

// ✅ IMPORTANT: Never self-fetch /api/auth/session from within API routes.
// Use Anything's server-side auth() to read the session for *this request*.

async function getActorFromRequest(request) {
  const session = await auth();

  const userId = session?.user?.id ? String(session.user.id) : null;
  if (!userId) {
    return {
      ok: false,
      response: jsonError(401, "UNAUTHORIZED", "ログインが必要です。"),
    };
  }

  return {
    ok: true,
    userId,
    rawUserId: session.user.id,
    email: session.user.email ? String(session.user.email) : null,
  };
}

function parseWorkspaceIdHeader(request) {
  const raw = request.headers.get("x-workspace-id");
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

async function listMemberships(userId) {
  const rows = await sql(
    `SELECT workspace_id, role
     FROM workspace_members
     WHERE user_id = $1
     ORDER BY workspace_id ASC`,
    [String(userId)],
  );

  return (rows || [])
    .map((r) => ({
      workspaceId: Number(r.workspace_id),
      role: r.role ? String(r.role) : null,
    }))
    .filter((m) => Number.isFinite(m.workspaceId) && m.workspaceId > 0);
}

function isWriteOrConsumeMethod(method) {
  const m = String(method || "").toUpperCase();
  // Treat non-GET as strict by default (write/consume safety)
  return m !== "GET" && m !== "HEAD" && m !== "OPTIONS";
}

/**
 * Workspace guard (Day4+):
 * - Auth: session via Anything auth()
 * - Authorization: workspace_members only
 * - Returns role for the selected workspace
 *
 * Safety:
 * - By default, non-GET requests are "strict" (no fallback) to prevent accidental writes
 *   to the wrong workspace when x-workspace-id is missing/invalid.
 * - You can override this via requireWorkspaceContext(request, { strict: false }).
 */
export async function requireWorkspaceContext(request, options = {}) {
  const actor = await getActorFromRequest(request);
  if (!actor.ok) return actor;

  const strictForMethod =
    options && Object.prototype.hasOwnProperty.call(options, "strict")
      ? !!options.strict
      : isWriteOrConsumeMethod(request?.method);

  const memberships = await listMemberships(actor.userId);

  if (!memberships.length) {
    // We intentionally do NOT auto-create a workspace here.
    // Bootstrap is done via GET /api/workspaces (idempotent).
    return {
      ok: false,
      response: jsonError(
        403,
        "NO_WORKSPACE",
        "workspace が未作成です。/api/workspaces を開いて初期化してください。",
      ),
    };
  }

  const requestedWorkspaceId = parseWorkspaceIdHeader(request);
  const idSet = new Set(memberships.map((m) => Number(m.workspaceId)));

  const strict = strictForMethod;

  const strictError = (reason) => {
    // Log helps audits/debugging. Do not include secrets.
    console.warn("workspaceGuard: strict context rejected", {
      reason,
      method: request?.method || null,
      userId: actor.userId,
      requestedWorkspaceId: requestedWorkspaceId || null,
      availableWorkspaceIds: Array.from(idSet),
    });

    return {
      ok: false,
      response: jsonError(
        403,
        "WORKSPACE_CONTEXT_INVALID",
        "選択中のワークスペースが無効です。ワークスペースを選び直してください。",
        {
          requestedWorkspaceId: requestedWorkspaceId || null,
          availableWorkspaceIds: Array.from(idSet),
          reason,
        },
      ),
    };
  };

  // header missing/invalid
  if (!requestedWorkspaceId) {
    if (strict) {
      return strictError("missing_or_invalid_header");
    }

    // existing behavior (read-only fallback policy)
    if (memberships.length === 1) {
      return {
        ok: true,
        workspaceId: memberships[0].workspaceId,
        role: memberships[0].role,
        userId: actor.userId,
        rawUserId: actor.rawUserId,
      };
    }

    return {
      ok: false,
      response: jsonError(
        400,
        "WORKSPACE_REQUIRED",
        "x-workspace-id が必要です。",
        { availableWorkspaceIds: Array.from(idSet) },
      ),
    };
  }

  // header provided but not a member
  if (!idSet.has(Number(requestedWorkspaceId))) {
    if (strict) {
      return strictError("not_a_member");
    }

    const fallback = memberships[0];
    return {
      ok: true,
      workspaceId: fallback.workspaceId,
      role: fallback.role,
      userId: actor.userId,
      rawUserId: actor.rawUserId,
      wasFallback: true,
      requestedWorkspaceId,
    };
  }

  const found = memberships.find(
    (m) => Number(m.workspaceId) === Number(requestedWorkspaceId),
  );

  // ✅ Leak-proof guard: for write/consume methods, enforce email verification
  // at the common entrance (after workspace selection is validated).
  const shouldRequireEmailVerified =
    strict &&
    !(options &&
    Object.prototype.hasOwnProperty.call(options, "requireEmailVerified")
      ? options.requireEmailVerified === false
      : false);

  if (shouldRequireEmailVerified) {
    const verified = await requireEmailVerified({
      rawUserId: actor.rawUserId,
      reason: "workspace_write_or_consume",
    });
    if (!verified.ok) {
      return verified;
    }
  }

  return {
    ok: true,
    workspaceId: Number(requestedWorkspaceId),
    role: found?.role || null,
    userId: actor.userId,
    rawUserId: actor.rawUserId,
  };
}
