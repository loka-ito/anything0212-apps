import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// PATCH /api/creators/:id/archive
// Creator をアーカイブ状態にする（is_archived=true）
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

  // archived_by は旧スキーマ互換（数値ID前提）のため、Phase2では安全に NULL
  const archivedBy = null;

  try {
    const result = await sql(
      `UPDATE creators
       SET is_archived = TRUE,
           archived_at = NOW(),
           archived_by = $2,
           updated_at = NOW()
       WHERE id = $1 AND workspace_id = $3
       RETURNING id`,
      [idNum, archivedBy, workspaceId],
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
    console.error("Creator archive error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_ARCHIVE_FAILED",
          message:
            error?.message ||
            "クリエイターのアーカイブに失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
