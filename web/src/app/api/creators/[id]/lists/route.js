import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { ensureListsSchema } from "../../../lists/route";

// GET /api/creators/:id/lists
// 指定クリエイターが所属している List 一覧を返す
export async function GET(request, { params }) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    await ensureListsSchema();

    const rawId = params?.id;
    const creatorId = Number(rawId);
    if (!rawId || Number.isNaN(creatorId)) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_CREATOR_ID",
            message: "クリエイターIDが不正です。",
          },
        },
        { status: 400 },
      );
    }

    const rows = await sql(
      `SELECT
         l.id,
         l.name,
         l.description,
         l.updated_at,
         lc.status,
         lc.note
       FROM list_creators lc
       JOIN lists l ON l.id = lc.list_id AND l.workspace_id = $2
       WHERE lc.creator_id = $1 AND lc.workspace_id = $2
       ORDER BY l.updated_at DESC, l.id DESC`,
      [creatorId, workspaceId],
    );

    const items = rows.map((r) => ({
      listId: r.id,
      name: r.name,
      description: r.description,
      // v1.1: API命名は judgement_* を正とする（互換のため status/note も残す）
      judgementStatus: r.status,
      judgementNote: r.note,
      status: r.status,
      note: r.note,
      updatedAt: r.updated_at,
    }));

    return Response.json({ success: true, data: { items } });
  } catch (error) {
    console.error("Creator lists GET error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_LISTS_FETCH_FAILED",
          message:
            error?.message ||
            "所属リストの取得に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
