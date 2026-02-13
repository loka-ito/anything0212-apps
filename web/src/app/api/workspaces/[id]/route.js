import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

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

export async function PATCH(request, { params }) {
  try {
    const guard = await requireWorkspaceContext(request, { strict: true });
    if (!guard.ok) {
      return guard.response;
    }

    const targetIdRaw = params?.id;
    const targetId = Number(targetIdRaw);
    if (!Number.isFinite(targetId) || targetId <= 0) {
      return jsonError(400, "INVALID_WORKSPACE_ID", "workspaceId が不正です。");
    }

    // Safety: header workspace and URL workspace must match
    if (Number(guard.workspaceId) !== Number(targetId)) {
      return jsonError(
        403,
        "WORKSPACE_MISMATCH",
        "選択中のワークスペースと対象が一致しません。",
        {
          requestedWorkspaceId: guard.workspaceId,
          targetWorkspaceId: targetId,
        },
      );
    }

    if (guard.role !== "owner") {
      return jsonError(
        403,
        "FORBIDDEN_NOT_OWNER",
        "オーナーのみ操作できます。",
      );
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

    const rows = await sql(
      `UPDATE workspaces
       SET name = $2,
           updated_at = now()
       WHERE id = $1
       RETURNING id, name, system_key, created_by_user_id, created_at, updated_at`,
      [String(targetId), rawName],
    );

    const w = rows?.[0] || null;
    if (!w?.id) {
      return jsonError(
        404,
        "WORKSPACE_NOT_FOUND",
        "workspace が見つかりません。",
      );
    }

    return Response.json({
      success: true,
      data: {
        workspace: {
          id: w.id,
          name: w.name,
          systemKey: w.system_key || null,
          createdByUserId: w.created_by_user_id || null,
          createdAt: w.created_at,
          updatedAt: w.updated_at,
        },
      },
    });
  } catch (error) {
    console.error("PATCH /api/workspaces/[id] error:", error);
    return jsonError(
      500,
      "WORKSPACE_UPDATE_FAILED",
      error?.message || "workspace名の変更に失敗しました。",
    );
  }
}
