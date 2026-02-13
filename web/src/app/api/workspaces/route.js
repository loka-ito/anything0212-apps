import sql from "@/app/api/utils/sql";
import { auth } from "@/auth";
import { requireEmailVerified } from "../utils/emailVerifiedGuard.js";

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

function parseDesiredWorkspaceId(request) {
  const raw = request.headers.get("x-workspace-id");
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  // NOTE: ID type must match DB actual type (bigint/uuid/etc).
  // We treat header as string and only compare via String() later.
  return trimmed;
}

function personalSystemKeyForUser(userId) {
  return `personal_${String(userId)}`;
}

async function ensurePersonalWorkspaceForUser(userId) {
  const key = personalSystemKeyForUser(userId);

  // 1) already exists?
  const existing = await sql(
    `SELECT id FROM workspaces WHERE system_key = $1 LIMIT 1`,
    [key],
  );

  let workspaceId = existing?.[0]?.id ?? null;

  // 2) create if missing
  if (!workspaceId) {
    const inserted = await sql(
      `INSERT INTO workspaces (name, system_key, created_by_user_id)
       VALUES ('Personal', $1, $2)
       RETURNING id`,
      [key, String(userId)],
    );
    workspaceId = inserted?.[0]?.id ?? null;
  }

  if (!workspaceId) {
    throw new Error("personal workspace の作成に失敗しました");
  }

  // 3) ensure membership (idempotent)
  await sql(
    `INSERT INTO workspace_members (workspace_id, user_id, role)
     VALUES ($1, $2, 'owner')
     ON CONFLICT (workspace_id, user_id) DO NOTHING`,
    [workspaceId, String(userId)],
  );

  return workspaceId;
}

async function listWorkspacesForUser(userId) {
  const rows = await sql(
    `SELECT w.id, w.name, w.system_key, wm.role
     FROM workspace_members wm
     JOIN workspaces w ON w.id = wm.workspace_id
     WHERE wm.user_id = $1
     ORDER BY w.id ASC`,
    [String(userId)],
  );

  return (rows || []).map((r) => ({
    id: r.id, // keep DB type (bigint/uuid/etc)
    name: r.name,
    systemKey: r.system_key || null,
    role: r.role,
  }));
}

function resolveCurrentWorkspaceId({ workspaces, desiredWorkspaceId, userId }) {
  const desiredStr = desiredWorkspaceId ? String(desiredWorkspaceId) : null;

  if (desiredStr) {
    const found = (workspaces || []).find((w) => String(w?.id) === desiredStr);
    if (found?.id) return found.id;
  }

  const personalKey = personalSystemKeyForUser(userId);
  const personal = (workspaces || []).find((w) => w?.systemKey === personalKey);
  if (personal?.id) return personal.id;

  if ((workspaces || []).length) return workspaces[0]?.id ?? null;
  return null;
}

// ✅ Attempt to create a trialing subscription row (idempotent). This should NEVER break /api/workspaces.
async function ensureTrialSubscriptionForWorkspace(workspaceId) {
  if (workspaceId == null) return;

  // 1) If a row already exists, do nothing (idempotent)
  try {
    const existing = await sql(
      `SELECT * FROM workspace_subscriptions WHERE workspace_id = $1 LIMIT 1`,
      [String(workspaceId)],
    );
    if (existing?.[0]) {
      return;
    }
  } catch (e) {
    // If even SELECT fails (schema mismatch), log and stop attempting inserts.
    console.error(
      "ensureTrialSubscriptionForWorkspace: failed to SELECT from workspace_subscriptions",
      e,
    );
    return;
  }

  // 2) Build an INSERT that matches the actual schema (avoid hardcoding columns)
  try {
    const colsRows = await sql(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'workspace_subscriptions'`,
      [],
    );

    const colSet = new Set((colsRows || []).map((r) => String(r.column_name)));

    if (!colSet.has("workspace_id")) {
      console.error(
        "ensureTrialSubscriptionForWorkspace: workspace_subscriptions.workspace_id column missing",
      );
      return;
    }

    const columns = ["workspace_id"];
    const valuesSqlParts = ["$1"]; // workspaceId
    const values = [String(workspaceId)];
    let p = 2;

    if (colSet.has("status")) {
      columns.push("status");
      valuesSqlParts.push(`$${p++}`);
      values.push("trialing");
    }

    // Optional period columns
    if (colSet.has("current_period_start")) {
      columns.push("current_period_start");
      valuesSqlParts.push("now()");
    }
    if (colSet.has("current_period_end")) {
      columns.push("current_period_end");
      valuesSqlParts.push("now() + interval '14 days'");
    }

    if (colSet.has("cancel_at_period_end")) {
      columns.push("cancel_at_period_end");
      valuesSqlParts.push("FALSE");
    }

    if (colSet.has("updated_at")) {
      columns.push("updated_at");
      valuesSqlParts.push("now()");
    }

    const insertSql = `INSERT INTO workspace_subscriptions (${columns.join(", ")})\nVALUES (${valuesSqlParts.join(", ")})\nON CONFLICT (workspace_id) DO NOTHING`;

    await sql(insertSql, values);
  } catch (e) {
    // Important: do not break /api/workspaces; log only.
    console.error(
      "ensureTrialSubscriptionForWorkspace: failed to INSERT trial subscription",
      e,
    );
  }
}

export async function GET(request) {
  try {
    const session = await auth();

    const userId = session?.user?.id ? String(session.user.id) : null;
    if (!userId) {
      return jsonError(401, "UNAUTHORIZED", "ログインが必要です。");
    }

    // Bootstrap: if user has no memberships, create personal workspace + membership
    const cntRows = await sql(
      `SELECT COUNT(*)::bigint AS cnt
       FROM workspace_members
       WHERE user_id = $1`,
      [userId],
    );
    const cnt = parseInt(String(cntRows?.[0]?.cnt || "0"), 10);

    if (cnt === 0) {
      await ensurePersonalWorkspaceForUser(userId);
    }

    const desiredWorkspaceId = parseDesiredWorkspaceId(request);
    const workspaces = await listWorkspacesForUser(userId);

    const currentWorkspaceId = resolveCurrentWorkspaceId({
      workspaces,
      desiredWorkspaceId,
      userId,
    });

    // ✅ Always attempt trial bootstrap for the selected workspace (idempotent)
    await ensureTrialSubscriptionForWorkspace(currentWorkspaceId);

    return Response.json({
      success: true,
      data: {
        currentWorkspaceId,
        workspaces,
      },
    });
  } catch (error) {
    console.error("GET /api/workspaces error:", error);
    return jsonError(
      500,
      "WORKSPACES_LIST_FAILED",
      error?.message || "workspace一覧の取得に失敗しました。",
    );
  }
}

export async function POST(request) {
  try {
    const session = await auth();

    const userId = session?.user?.id ? String(session.user.id) : null;
    if (!userId) {
      return jsonError(401, "UNAUTHORIZED", "ログインが必要です。");
    }

    // ✅ Email not verified: block all write actions.
    const verified = await requireEmailVerified({
      rawUserId: session.user.id,
      reason: "workspace_create",
    });
    if (!verified.ok) {
      return verified.response;
    }

    const body = await request.json().catch(() => ({}));
    const rawName = typeof body?.name === "string" ? body.name.trim() : "";

    if (!rawName) {
      return jsonError(400, "INVALID_NAME", "workspace名は必須です。");
    }
    if (rawName.length > 120) {
      return jsonError(
        400,
        "NAME_TOO_LONG",
        "workspace名が長すぎます（最大120文字）",
      );
    }

    const createdRows = await sql(
      `INSERT INTO workspaces (name, system_key, created_by_user_id)
       VALUES ($1, NULL, $2)
       RETURNING id, name, system_key, created_by_user_id, created_at, updated_at`,
      [rawName, userId],
    );

    const w = createdRows?.[0];
    const wid = w?.id ?? null;
    if (!wid) {
      throw new Error("workspace作成に失敗しました");
    }

    await sql(
      `INSERT INTO workspace_members (workspace_id, user_id, role)
       VALUES ($1, $2, 'owner')
       ON CONFLICT (workspace_id, user_id) DO NOTHING`,
      [wid, userId],
    );

    return Response.json(
      {
        success: true,
        data: {
          workspace: {
            id: wid,
            name: w.name,
            systemKey: w.system_key || null,
            createdByUserId: w.created_by_user_id || null,
            createdAt: w.created_at,
            updatedAt: w.updated_at,
          },
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("POST /api/workspaces error:", error);
    return jsonError(
      500,
      "WORKSPACE_CREATE_FAILED",
      error?.message || "workspaceの作成に失敗しました。",
    );
  }
}
