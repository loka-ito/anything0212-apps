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

// POST /api/workspaces/:id/members/remove
// body: { userId: string }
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
    const targetUserId = body?.userId != null ? String(body.userId).trim() : "";

    if (!targetUserId) {
      return jsonError(400, "INVALID_USER_ID", "userId が必要です。");
    }

    // cannot remove self
    if (String(targetUserId) === String(actor.actorUserId)) {
      return jsonError(409, "CANNOT_REMOVE_SELF", "自分自身を削除できません。");
    }

    const targetRows = await sql(
      `SELECT user_id
       FROM workspace_members
       WHERE workspace_id = $1 AND user_id = $2
       LIMIT 1`,
      [Number(workspaceId), String(targetUserId)],
    );

    if (!targetRows.length) {
      return jsonError(404, "MEMBER_NOT_FOUND", "メンバーが見つかりません。");
    }

    await sql(
      `DELETE FROM workspace_members
       WHERE workspace_id = $1 AND user_id = $2`,
      [Number(workspaceId), String(targetUserId)],
    );

    return Response.json({ success: true });
  } catch (error) {
    console.error("POST /api/workspaces/[id]/members/remove error:", error);
    return jsonError(
      500,
      "MEMBER_REMOVE_FAILED",
      error?.message || "メンバーの削除に失敗しました。",
    );
  }
}
