import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { ensureListsSchema } from "../../../../route";

const ALLOWED_STATUSES = new Set(["unreviewed", "ok", "ng", "hold"]);

// PATCH /api/lists/:id/creators/:creatorId/status
export async function PATCH(request, { params }) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    await ensureListsSchema();

    const rawListId = params?.id;
    const listId = Number(rawListId);
    const rawCreatorId = params?.creatorId;
    const creatorId = Number(rawCreatorId);

    if (
      !rawListId ||
      Number.isNaN(listId) ||
      !rawCreatorId ||
      Number.isNaN(creatorId)
    ) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_PARAMS",
            message: "リストIDまたはクリエイターIDが不正です。",
          },
        },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawStatus =
      typeof body?.judgementStatus === "string"
        ? body.judgementStatus
        : body?.status;
    const status = String(rawStatus || "").trim();

    if (!ALLOWED_STATUSES.has(status)) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_STATUS",
            message:
              "judgementStatus は unreviewed / ok / ng / hold のいずれかを指定してください。",
          },
        },
        { status: 400 },
      );
    }

    const listRows = await sql(
      "SELECT id FROM lists WHERE id = $1 AND workspace_id = $2",
      [listId, workspaceId],
    );

    if (!listRows.length) {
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

    const membershipRows = await sql(
      `SELECT list_id, creator_id
       FROM list_creators
       WHERE list_id = $1 AND creator_id = $2 AND workspace_id = $3`,
      [listId, creatorId, workspaceId],
    );

    if (!membershipRows.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "MEMBERSHIP_NOT_FOUND",
            message: "このリストには指定されたクリエイターが含まれていません。",
          },
        },
        { status: 404 },
      );
    }

    const rows = await sql(
      `UPDATE list_creators
       SET status = $1,
           updated_at = now(),
           last_updated_via = 'owner',
           last_updated_ip = NULL
       WHERE list_id = $2 AND creator_id = $3 AND workspace_id = $4 AND status IS DISTINCT FROM $1
       RETURNING list_id, creator_id, status, updated_at`,
      [status, listId, creatorId, workspaceId],
    );

    if (rows.length > 0) {
      await sql(
        "UPDATE lists SET updated_at = now() WHERE id = $1 AND workspace_id = $2",
        [listId, workspaceId],
      );
      const row = rows[0];

      return Response.json({
        success: true,
        data: {
          listId: row.list_id,
          creatorId: row.creator_id,
          judgementStatus: row.status,
          status: row.status,
          updatedAt: row.updated_at,
          changed: true,
        },
      });
    }

    return Response.json({
      success: true,
      data: {
        listId,
        creatorId,
        judgementStatus: status,
        status,
        changed: false,
      },
    });
  } catch (error) {
    console.error("List creator status PATCH error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "LIST_CREATOR_STATUS_FAILED",
          message:
            error?.message ||
            "ステータス更新に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
