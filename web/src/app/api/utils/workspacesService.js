import sql from "@/app/api/utils/sql";
import { getToken } from "@auth/core/jwt";

function jsonError(status, code, message) {
  return Response.json(
    {
      success: false,
      error: { code, message },
    },
    { status },
  );
}

// NOTE: legacy name kept to minimize changes.
// New rule: allowlist is removed. This guard now means "authenticated actor".
export async function requireOwnerActor(request) {
  if (!process.env.AUTH_SECRET) {
    return {
      ok: false,
      response: jsonError(
        500,
        "AUTH_SECRET_MISSING",
        "AUTH_SECRET が未設定です。",
      ),
    };
  }

  let jwt = null;
  try {
    jwt = await getToken({
      req: request,
      secret: process.env.AUTH_SECRET,
      secureCookie: !!process.env.AUTH_URL?.startsWith("https"),
    });
  } catch (e) {
    console.error("workspacesService: getToken failed", e);
    jwt = null;
  }

  const rawUserId = jwt?.sub || null;
  if (!rawUserId) {
    return {
      ok: false,
      response: jsonError(401, "UNAUTHORIZED", "ログインが必要です。"),
    };
  }

  const userId = String(rawUserId);
  return { ok: true, userId, rawUserId };
}

export async function ensureLegacyPersonalWorkspace() {
  const rows = await sql(
    `SELECT id FROM workspaces WHERE system_key = 'legacy_personal' LIMIT 1`,
  );
  if (rows.length) return Number(rows[0].id);

  const inserted = await sql(
    `INSERT INTO workspaces (name, system_key, created_by_user_id)
     VALUES ('Personal', 'legacy_personal', NULL)
     RETURNING id`,
  );
  return Number(inserted[0].id);
}

export async function ensureMembership({
  workspaceId,
  userId,
  role = "owner",
}) {
  await sql(
    `INSERT INTO workspace_members (workspace_id, user_id, role)
     VALUES ($1, $2, $3)
     ON CONFLICT (workspace_id, user_id) DO NOTHING`,
    [workspaceId, userId, role],
  );
}

export async function listWorkspacesForUser(userId) {
  const rows = await sql(
    `SELECT
       w.id,
       w.name,
       w.system_key,
       wm.role
     FROM workspace_members wm
     JOIN workspaces w ON w.id = wm.workspace_id
     WHERE wm.user_id = $1
     ORDER BY w.id ASC`,
    [userId],
  );

  return (rows || []).map((r) => ({
    id: Number(r.id),
    name: r.name,
    systemKey: r.system_key || null,
    role: r.role,
  }));
}

export function resolveCurrentWorkspaceId({ workspaces, desiredWorkspaceId }) {
  const membershipIds = new Set((workspaces || []).map((w) => Number(w.id)));

  if (
    desiredWorkspaceId &&
    Number.isFinite(Number(desiredWorkspaceId)) &&
    membershipIds.has(Number(desiredWorkspaceId))
  ) {
    return Number(desiredWorkspaceId);
  }

  // Prefer a non-legacy workspace if available (better UX for invite-based users)
  const nonLegacy = (workspaces || []).find(
    (w) => w?.systemKey !== "legacy_personal",
  );
  if (nonLegacy?.id) return Number(nonLegacy.id);

  const legacyInList = (workspaces || []).find(
    (w) => w?.systemKey === "legacy_personal",
  );
  if (legacyInList?.id) return Number(legacyInList.id);

  if ((workspaces || []).length === 1) return Number(workspaces[0].id);

  return null;
}

export async function getWorkspacesApiData({ request, actor }) {
  // Ensure the legacy Personal workspace exists (global row),
  // but do NOT automatically add membership unless the user has no workspaces at all.
  const legacyId = await ensureLegacyPersonalWorkspace();

  let workspaces = await listWorkspacesForUser(actor.userId);

  // If the user has zero workspaces, attach them to legacy_personal as owner
  // (normal non-invite signup / first-time users).
  if (!workspaces.length) {
    await ensureMembership({
      workspaceId: legacyId,
      userId: actor.userId,
      role: "owner",
    });
    workspaces = await listWorkspacesForUser(actor.userId);
  }

  // If the user has at least one non-legacy workspace, hide legacy_personal from the list
  // so invite-based users don't see "Personal".
  const hasNonLegacy = (workspaces || []).some(
    (w) => w?.systemKey && w.systemKey !== "legacy_personal",
  );

  const visibleWorkspaces = hasNonLegacy
    ? (workspaces || []).filter((w) => w?.systemKey !== "legacy_personal")
    : workspaces;

  const desiredRaw = request.headers.get("x-workspace-id");
  const desired = desiredRaw ? Number(desiredRaw) : null;

  const currentWorkspaceId = resolveCurrentWorkspaceId({
    workspaces: visibleWorkspaces,
    desiredWorkspaceId: desired,
  });

  return { currentWorkspaceId, workspaces: visibleWorkspaces };
}

export async function createWorkspaceForActor({ name, actor }) {
  const rawName = typeof name === "string" ? name.trim() : "";
  if (!rawName) {
    return {
      ok: false,
      response: jsonError(400, "INVALID_NAME", "workspace名は必須です。"),
    };
  }
  if (rawName.length > 120) {
    return {
      ok: false,
      response: jsonError(
        400,
        "NAME_TOO_LONG",
        "workspace名が長すぎます（最大120文字）",
      ),
    };
  }

  // Ensure legacy workspace exists, but don't force membership if the user already has workspaces.
  const legacyId = await ensureLegacyPersonalWorkspace();
  const existing = await listWorkspacesForUser(actor.userId);
  if (!existing.length) {
    await ensureMembership({
      workspaceId: legacyId,
      userId: actor.userId,
      role: "owner",
    });
  }

  const createdRows = await sql(
    `INSERT INTO workspaces (name, system_key, created_by_user_id)
     VALUES ($1, NULL, $2)
     RETURNING id, name, system_key, created_by_user_id, created_at, updated_at`,
    [rawName, actor.rawUserId ? String(actor.rawUserId) : null],
  );

  const w = createdRows[0];
  const wid = Number(w.id);

  await ensureMembership({ workspaceId: wid, userId: actor.userId });

  return {
    ok: true,
    workspace: {
      id: wid,
      name: w.name,
      systemKey: w.system_key || null,
      createdByUserId: w.created_by_user_id || null,
      createdAt: w.created_at,
      updatedAt: w.updated_at,
    },
  };
}

export async function deleteWorkspaceDeep({
  workspaceId,
  workspaceName = null,
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid)) {
    return { ok: false, counts: null };
  }

  // Always best-effort; for e2e cleanup.
  const [inv, mem, ws] = await sql.transaction((txn) => [
    txn(`DELETE FROM workspace_invites WHERE workspace_id = $1 RETURNING id`, [
      wid,
    ]),
    txn(`DELETE FROM workspace_members WHERE workspace_id = $1 RETURNING id`, [
      wid,
    ]),
    txn(
      workspaceName
        ? `DELETE FROM workspaces WHERE id = $1 AND name = $2 RETURNING id`
        : `DELETE FROM workspaces WHERE id = $1 RETURNING id`,
      workspaceName ? [wid, String(workspaceName)] : [wid],
    ),
  ]);

  return {
    ok: true,
    counts: {
      workspaceInvitesDeleted: Array.isArray(inv) ? inv.length : 0,
      workspaceMembersDeleted: Array.isArray(mem) ? mem.length : 0,
      workspacesDeleted: Array.isArray(ws) ? ws.length : 0,
    },
  };
}

// ------------------------------
// Invites (Phase2.7): shared DB logic
// - create: workspace確定済みの入口（route側で requireWorkspaceContext を通す）
// - accept: workspace未確定の入口なので requireWorkspaceContext は使わない
// ------------------------------

export async function createWorkspaceInvite({
  workspaceId,
  role = "member",
  token,
  inviteeEmail = null,
  invitedByUserId = null,
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("createWorkspaceInvite: workspaceId is required");
  }

  const r = role === "owner" || role === "member" ? role : "member";
  const t = typeof token === "string" ? token.trim() : "";
  if (!t) {
    throw new Error("createWorkspaceInvite: token is required");
  }

  const emailRaw = typeof inviteeEmail === "string" ? inviteeEmail.trim() : "";
  const email = emailRaw || null;

  const invitedBy = invitedByUserId ? String(invitedByUserId) : null;

  const rows = await sql(
    `INSERT INTO workspace_invites (workspace_id, role, token, invitee_email, invited_by_user_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, workspace_id, role, token, invitee_email, invited_by_user_id, expires_at, accepted_at, created_at`,
    [wid, r, t, email, invitedBy],
  );

  const inv = rows?.[0];
  return {
    id: Number(inv.id),
    workspaceId: Number(inv.workspace_id),
    role: inv.role,
    token: inv.token,
    inviteeEmail: inv.invitee_email || null,
    invitedByUserId: inv.invited_by_user_id || null,
    expiresAt: inv.expires_at || null,
    acceptedAt: inv.accepted_at || null,
    createdAt: inv.created_at,
  };
}

export async function acceptWorkspaceInvite({
  token,
  actorUserId,
  actorRawUserId = null,
}) {
  const t = typeof token === "string" ? token.trim() : "";
  if (!t) {
    throw new Error("acceptWorkspaceInvite: token is required");
  }

  const userId = actorUserId ? String(actorUserId) : "";
  if (!userId) {
    throw new Error("acceptWorkspaceInvite: actorUserId is required");
  }

  const inviteRows = await sql(
    `SELECT id, workspace_id, role, token, expires_at, accepted_at
     FROM workspace_invites
     WHERE token = $1
     LIMIT 1`,
    [t],
  );

  if (!inviteRows.length) {
    return {
      ok: false,
      status: 404,
      code: "INVITE_NOT_FOUND",
      message: "招待が見つかりません。",
    };
  }

  const inv = inviteRows[0];

  if (inv.expires_at && new Date(inv.expires_at).getTime() < Date.now()) {
    return {
      ok: false,
      status: 410,
      code: "INVITE_EXPIRED",
      message: "招待の有効期限が切れています。",
    };
  }

  const workspaceId = Number(inv.workspace_id);
  if (!Number.isFinite(workspaceId) || workspaceId <= 0) {
    return {
      ok: false,
      status: 500,
      code: "INVITE_INVALID",
      message: "招待のworkspace情報が不正です。",
    };
  }

  const role =
    inv.role === "owner" || inv.role === "member" ? inv.role : "member";

  // 1) membershipを作る
  await sql(
    `INSERT INTO workspace_members (workspace_id, user_id, role)
     VALUES ($1, $2, $3)
     ON CONFLICT (workspace_id, user_id) DO NOTHING`,
    [workspaceId, userId, role],
  );

  // 2) invite受諾状態を更新（冪等）
  await sql(
    `UPDATE workspace_invites
     SET accepted_at = COALESCE(accepted_at, now()),
         accepted_by_user_id = COALESCE(accepted_by_user_id, $2)
     WHERE token = $1`,
    [t, actorRawUserId ? String(actorRawUserId) : null],
  );

  const wsRows = await sql(
    `SELECT id, name, system_key
     FROM workspaces
     WHERE id = $1
     LIMIT 1`,
    [workspaceId],
  );

  const ws = wsRows?.[0] || null;

  return {
    ok: true,
    status: 200,
    data: {
      workspace: ws
        ? {
            id: Number(ws.id),
            name: ws.name,
            systemKey: ws.system_key || null,
          }
        : { id: workspaceId, name: null, systemKey: null },
      membership: {
        workspaceId,
        userId,
        role,
      },
    },
  };
}

export async function deleteWorkspaceInviteById({ inviteId }) {
  const id = Number(inviteId);
  if (!id || Number.isNaN(id)) {
    return { ok: false, deletedCount: 0 };
  }

  const rows = await sql(
    `DELETE FROM workspace_invites WHERE id = $1 RETURNING id`,
    [id],
  );

  return { ok: true, deletedCount: Array.isArray(rows) ? rows.length : 0 };
}
