import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { ensureListsSchema } from "../../route";
import { randomUUID } from "crypto";

// POST /api/lists/:id/rotate-public-token
// body (optional):
// - { enabled: false } => 共有停止（public_token = null）
// - omitted / otherwise => 共有URLを発行または再生成
export async function POST(request, { params }) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    await ensureListsSchema();

    const rawId = params?.id;
    const listId = Number(rawId);
    if (!rawId || Number.isNaN(listId)) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_LIST_ID",
            message: "リストIDが不正です。",
          },
        },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const shouldDisable =
      body?.enabled === false ||
      String(body?.action || "").trim() === "disable";

    const nextToken = shouldDisable ? null : randomUUID();

    const rows = await sql(
      `UPDATE lists
       SET public_token = $1,
           updated_at = now()
       WHERE id = $2 AND workspace_id = $3
       RETURNING id, public_token`,
      [nextToken, listId, workspaceId],
    );

    if (!rows.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "LIST_NOT_FOUND",
            message: "指定されたリストが見つかりません。",
          },
        },
        { status: 404 },
      );
    }

    return Response.json({
      success: true,
      data: {
        id: rows[0].id,
        publicToken: rows[0].public_token || null,
        sharingEnabled: Boolean(rows[0].public_token),
      },
    });
  } catch (error) {
    console.error("List rotate public token POST error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "LIST_ROTATE_PUBLIC_TOKEN_FAILED",
          message:
            error?.message ||
            "共有設定の更新に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
