import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// PATCH /api/creators/:id/restore
// Creator のアーカイブを解除する（is_archived=false）
export async function PATCH(request, { params }) {
  const rawId = params?.id;
  const idNum = Number(rawId);

  if (!rawId || Number.isNaN(idNum) || idNum <= 0) {
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_CREATOR_ID",
          message: "有効なクリエイターIDではありません。",
        },
      },
      { status: 400 },
    );
  }

  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;
  const workspaceId = ctx.workspaceId;

  try {
    const result = await sql(
      `UPDATE creators
       SET is_archived = FALSE,
           archived_at = NULL,
           archived_by = NULL,
           updated_at = NOW()
       WHERE id = $1 AND workspace_id = $2
       RETURNING id`,
      [idNum, workspaceId],
    );

    if (!result.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "CREATOR_NOT_FOUND",
            message: "指定されたクリエイターが見つかりません。",
          },
        },
        { status: 404 },
      );
    }

    return Response.json({
      success: true,
      data: { id: idNum },
    });
  } catch (error) {
    console.error("Creator restore error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_RESTORE_FAILED",
          message:
            error?.message ||
            "クリエイターのアーカイブ解除に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
