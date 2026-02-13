import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { logError, logInfo, logWarn } from "@/app/api/utils/opsLogger";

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

function normalizeRole(v) {
  const s = String(v || "")
    .trim()
    .toLowerCase();
  if (s === "owner") return "owner";
  if (s === "member") return "member";
  return null;
}

function parseUserId(params) {
  const raw = params?.userId;
  if (!raw) return null;
  const s = String(raw).trim();
  return s || null;
}

async function countOwners({ workspaceId }) {
  const rows = await sql(
    `SELECT COUNT(*)::int AS cnt
     FROM workspace_members
     WHERE workspace_id = $1 AND role = 'owner'`,
    [Number(workspaceId)],
  );
  const n = rows?.[0]?.cnt != null ? Number(rows[0].cnt) : 0;
  return Number.isFinite(n) ? n : 0;
}

export async function PATCH(request, { params }) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;

    if (ctx.role !== "owner") {
      logWarn("workspace_member_role_update_forbidden", {
        workspaceId: Number(ctx.workspaceId),
        actorUserId: ctx.userId ? String(ctx.userId) : null,
        actorRole: ctx.role,
      });
      return jsonError(403, "FORBIDDEN", "オーナーのみ権限変更できます。");
    }

    const workspaceId = Number(ctx.workspaceId);
    const userId = parseUserId(params);

    if (!userId) {
      return jsonError(400, "INVALID_USER_ID", "userId が不正です。");
    }

    const body = await request.json().catch(() => ({}));
    const nextRole = normalizeRole(body?.role);

    if (!nextRole) {
      return jsonError(400, "INVALID_ROLE", "role は owner/member のみです。");
    }

    const existingRows = await sql(
      `SELECT role
       FROM workspace_members
       WHERE workspace_id = $1 AND user_id = $2
       LIMIT 1`,
      [workspaceId, String(userId)],
    );

    if (!existingRows.length) {
      return jsonError(404, "NOT_FOUND", "対象ユーザーが見つかりません。");
    }

    const currentRole = existingRows?.[0]?.role
      ? String(existingRows[0].role)
      : null;

    // Prevent last owner from being demoted
    if (currentRole === "owner" && nextRole !== "owner") {
      const owners = await countOwners({ workspaceId });
      if (owners <= 1) {
        logWarn("workspace_member_last_owner_demotion_blocked", {
          workspaceId,
          targetUserId: String(userId),
          actorUserId: ctx.userId ? String(ctx.userId) : null,
        });
        return jsonError(
          409,
          "LAST_OWNER",
          "最後のオーナーはメンバーに変更できません。",
        );
      }
    }

    const updated = await sql(
      `UPDATE workspace_members
       SET role = $3,
           updated_at = now()
       WHERE workspace_id = $1 AND user_id = $2
       RETURNING workspace_id, user_id, role`,
      [workspaceId, String(userId), nextRole],
    );

    logInfo("workspace_member_role_updated", {
      workspaceId,
      targetUserId: String(userId),
      actorUserId: ctx.userId ? String(ctx.userId) : null,
      previousRole: currentRole,
      nextRole,
    });

    return Response.json({
      success: true,
      data: {
        member: updated?.[0]
          ? {
              workspaceId: Number(updated[0].workspace_id),
              userId: String(updated[0].user_id),
              role: String(updated[0].role),
            }
          : null,
      },
    });
  } catch (e) {
    logError(
      "workspace_member_role_update_failed",
      { method: request?.method, route: "/api/workspaces/members/[userId]" },
      e,
    );
    return jsonError(
      500,
      "MEMBER_UPDATE_FAILED",
      e?.message || "権限の変更に失敗しました。",
    );
  }
}

export async function DELETE(request, { params }) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;

    if (ctx.role !== "owner") {
      logWarn("workspace_member_delete_forbidden", {
        workspaceId: Number(ctx.workspaceId),
        actorUserId: ctx.userId ? String(ctx.userId) : null,
        actorRole: ctx.role,
      });
      return jsonError(403, "FORBIDDEN", "オーナーのみ削除できます。");
    }

    const workspaceId = Number(ctx.workspaceId);
    const userId = parseUserId(params);

    if (!userId) {
      return jsonError(400, "INVALID_USER_ID", "userId が不正です。");
    }

    const existingRows = await sql(
      `SELECT role
       FROM workspace_members
       WHERE workspace_id = $1 AND user_id = $2
       LIMIT 1`,
      [workspaceId, String(userId)],
    );

    if (!existingRows.length) {
      return jsonError(404, "NOT_FOUND", "対象ユーザーが見つかりません。");
    }

    const currentRole = existingRows?.[0]?.role
      ? String(existingRows[0].role)
      : null;

    // Prevent last owner from being removed
    if (currentRole === "owner") {
      const owners = await countOwners({ workspaceId });
      if (owners <= 1) {
        logWarn("workspace_member_last_owner_delete_blocked", {
          workspaceId,
          targetUserId: String(userId),
          actorUserId: ctx.userId ? String(ctx.userId) : null,
        });
        return jsonError(409, "LAST_OWNER", "最後のオーナーは削除できません。");
      }
    }

    await sql(
      `DELETE FROM workspace_members
       WHERE workspace_id = $1 AND user_id = $2`,
      [workspaceId, String(userId)],
    );

    logInfo("workspace_member_deleted", {
      workspaceId,
      targetUserId: String(userId),
      actorUserId: ctx.userId ? String(ctx.userId) : null,
      deletedRole: currentRole,
    });

    return Response.json({ success: true, data: { deleted: true } });
  } catch (e) {
    logError(
      "workspace_member_delete_failed",
      { method: request?.method, route: "/api/workspaces/members/[userId]" },
      e,
    );
    return jsonError(
      500,
      "MEMBER_DELETE_FAILED",
      e?.message || "メンバーの削除に失敗しました。",
    );
  }
}
