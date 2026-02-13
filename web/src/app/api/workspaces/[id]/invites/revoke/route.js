import { randomUUID } from "crypto";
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

async function requireOwnerForWorkspace({ workspaceId }) {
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

// POST /api/workspaces/:id/invites/revoke
// body: { inviteId: number }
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

    const actor = await requireOwnerForWorkspace({ workspaceId });
    if (!actor.ok) return actor.response;

    const body = await request.json().catch(() => ({}));
    const inviteId = Number(body?.inviteId);

    if (!Number.isFinite(inviteId) || inviteId <= 0) {
      return jsonError(400, "INVALID_INVITE_ID", "inviteId が必要です。");
    }

    const inviteRows = await sql(
      `SELECT id, workspace_id, token, accepted_at
       FROM workspace_invites
       WHERE id = $1
       LIMIT 1`,
      [inviteId],
    );

    if (!inviteRows.length) {
      return jsonError(404, "INVITE_NOT_FOUND", "招待が見つかりません。");
    }

    const inv = inviteRows[0];

    if (Number(inv.workspace_id) !== Number(workspaceId)) {
      return jsonError(
        403,
        "FORBIDDEN_INVITE",
        "この招待にアクセスできません。",
      );
    }

    if (inv.accepted_at) {
      return jsonError(
        409,
        "ALREADY_ACCEPTED",
        "この招待は既に受諾されています。",
      );
    }

    const currentToken = inv.token ? String(inv.token) : "";
    if (currentToken.startsWith("revoked:")) {
      // idempotent
      return Response.json({ success: true });
    }

    const revokedToken = `revoked:${inviteId}:${randomUUID()}`;

    await sql(
      `UPDATE workspace_invites
       SET token = $2
       WHERE id = $1`,
      [inviteId, revokedToken],
    );

    return Response.json({ success: true });
  } catch (error) {
    console.error("POST /api/workspaces/[id]/invites/revoke error:", error);
    return jsonError(
      500,
      "INVITE_REVOKE_FAILED",
      error?.message || "招待の取り消しに失敗しました。",
    );
  }
}
