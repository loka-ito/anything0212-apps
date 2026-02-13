import sql from "@/app/api/utils/sql";
import { auth } from "@/auth";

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

function parseWorkspaceIdParam(params) {
  const raw = params?.id;
  const n = Number(raw);
  if (!raw || !Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

async function requireOwnerForWorkspace({ request, workspaceId }) {
  const session = await auth();
  const actorUserId = session?.user?.id ? String(session.user.id) : null;

  if (!actorUserId) {
    return {
      ok: false,
      response: jsonError(401, "UNAUTHORIZED", "ログインが必要です。"),
    };
  }

  const rows = await sql(
    `SELECT role
     FROM workspace_members
     WHERE workspace_id = $1 AND user_id = $2
     LIMIT 1`,
    [Number(workspaceId), actorUserId],
  );

  if (!rows.length) {
    return {
      ok: false,
      response: jsonError(
        403,
        "FORBIDDEN_WORKSPACE",
        "この workspace にアクセスできません。",
      ),
    };
  }

  const role = rows?.[0]?.role ? String(rows[0].role) : null;
  if (role !== "owner") {
    return {
      ok: false,
      response: jsonError(403, "FORBIDDEN_ROLE", "オーナーのみ実行できます。"),
    };
  }

  return { ok: true, actorUserId };
}

// POST /api/workspaces/:id/members/list
// body: {}
export async function POST(request, { params }) {
  try {
    const workspaceId = parseWorkspaceIdParam(params);
    if (!workspaceId) {
      return jsonError(
        400,
        "INVALID_WORKSPACE_ID",
        "有効な workspace id が必要です。",
      );
    }

    const actor = await requireOwnerForWorkspace({ request, workspaceId });
    if (!actor.ok) return actor.response;

    // Active members
    // NOTE: Join strategy follows existing code in /api/workspaces/members:
    // LEFT JOIN auth_users au ON au.id::text = wm.user_id
    const activeRows = await sql(
      `SELECT
         wm.user_id,
         wm.role,
         wm.created_at,
         au.email,
         au.name
       FROM workspace_members wm
       LEFT JOIN auth_users au ON au.id::text = wm.user_id
       WHERE wm.workspace_id = $1
       ORDER BY
         CASE WHEN wm.role = 'owner' THEN 0 ELSE 1 END,
         wm.created_at ASC`,
      [Number(workspaceId)],
    );

    const activeMembers = (activeRows || []).map((r) => ({
      type: "active",
      userId: r?.user_id != null ? String(r.user_id) : null,
      email: r?.email ? String(r.email) : null,
      name: r?.name ? String(r.name) : null,
      role: r?.role === "owner" ? "owner" : "member",
    }));

    // Invited members
    // "revoked" is represented by token prefix: revoked:<inviteId>:<uuid>
    const invitedRows = await sql(
      `SELECT id, invitee_email, role, created_at
       FROM workspace_invites
       WHERE workspace_id = $1
         AND accepted_at IS NULL
         AND token NOT LIKE 'revoked:%'
       ORDER BY created_at ASC`,
      [Number(workspaceId)],
    );

    const invitedMembers = (invitedRows || []).map((r) => ({
      type: "invited",
      inviteId: r?.id != null ? Number(r.id) : null,
      email: r?.invitee_email ? String(r.invitee_email) : null,
      role: r?.role === "owner" ? "owner" : "member",
      invitedAt: r?.created_at ? new Date(r.created_at).toISOString() : null,
    }));

    return Response.json({
      success: true,
      data: {
        members: [...activeMembers, ...invitedMembers],
      },
    });
  } catch (error) {
    console.error("POST /api/workspaces/[id]/members/list error:", error);
    return jsonError(
      500,
      "MEMBERS_LIST_FAILED",
      error?.message || "メンバー一覧の取得に失敗しました。",
    );
  }
}
