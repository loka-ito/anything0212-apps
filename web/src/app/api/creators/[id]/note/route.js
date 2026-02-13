import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// PATCH /api/creators/:id/note
// body: { note: string }
export async function PATCH(request, { params }) {
  try {
    const rawId = params?.id;
    const creatorId = Number(rawId);
    if (!rawId || Number.isNaN(creatorId) || creatorId <= 0) {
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

    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const body = await request.json().catch(() => ({}));
    const noteRaw = body?.note;
    const note = noteRaw == null ? null : String(noteRaw);

    if (note != null && note.length > 10000) {
      return Response.json(
        {
          success: false,
          error: {
            code: "NOTE_TOO_LONG",
            message: "note が長すぎます（最大10000文字）",
          },
        },
        { status: 400 },
      );
    }

    const rows = await sql(
      `UPDATE creators
       SET note = $2,
           updated_at = now()
       WHERE id = $1 AND workspace_id = $3
       RETURNING id, note, updated_at`,
      [creatorId, note, workspaceId],
    );

    if (!rows.length) {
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
      data: {
        creatorId,
        note: rows[0].note,
        updatedAt: rows[0].updated_at,
      },
    });
  } catch (error) {
    console.error("PATCH /api/creators/:id/note error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_NOTE_UPDATE_FAILED",
          message: error?.message || "ノートの更新に失敗しました",
        },
      },
      { status: 500 },
    );
  }
}
