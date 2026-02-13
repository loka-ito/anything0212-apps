import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// PATCH /api/contents/:id/tombstone
// Content を墓石化する（deleted_at を現在時刻にセット）
export async function PATCH(request, { params }) {
  const id = Number(params?.id);

  if (!id || Number.isNaN(id)) {
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_CONTENT_ID",
          message: "有効なコンテンツIDではありません。",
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
      `UPDATE run_posts
       SET deleted_at = NOW()
       WHERE id = $1 AND workspace_id = $2
       RETURNING id`,
      [id, workspaceId],
    );

    if (!result.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "CONTENT_NOT_FOUND",
            message: "指定されたコンテンツが見つかりません。",
          },
        },
        { status: 404 },
      );
    }

    return Response.json({
      success: true,
      data: { id },
    });
  } catch (error) {
    console.error("Content tombstone error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CONTENT_TOMBSTONE_FAILED",
          message:
            error?.message ||
            "コンテンツの削除（墓石化）に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
