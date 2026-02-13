import sql from "@/app/api/utils/sql";
import { ensureListsSchema } from "../../lists/route";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

function normalizeCreatorIds(input) {
  const raw = Array.isArray(input) ? input : [];
  const ids = [];
  for (const v of raw) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) {
      ids.push(Math.trunc(n));
    }
  }
  return Array.from(new Set(ids));
}

function normalizeLabels(input) {
  const raw = Array.isArray(input) ? input : [];
  const labels = raw
    .map((s) => String(s || "").trim())
    .filter(Boolean)
    .slice(0, 50);
  return Array.from(new Set(labels));
}

export async function POST(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const body = await request.json().catch(() => null);
    const action = String(body?.action || "").trim();
    const creatorIds = normalizeCreatorIds(body?.creatorIds);
    const payload =
      body?.payload && typeof body.payload === "object" ? body.payload : {};

    if (!action) {
      return Response.json(
        {
          success: false,
          error: { code: "MISSING_ACTION", message: "action が必要です" },
        },
        { status: 400 },
      );
    }

    if (creatorIds.length === 0) {
      return Response.json(
        {
          success: false,
          error: {
            code: "MISSING_CREATOR_IDS",
            message: "creatorIds が必要です",
          },
        },
        { status: 400 },
      );
    }

    if (creatorIds.length > 500) {
      return Response.json(
        {
          success: false,
          error: {
            code: "TOO_MANY_CREATORS",
            message: "creatorIds が多すぎます（最大500件）",
          },
        },
        { status: 400 },
      );
    }

    const archivedByRaw = ctx.rawUserId ? Number(ctx.rawUserId) : NaN;
    const archivedBy = Number.isFinite(archivedByRaw) ? archivedByRaw : null;

    if (action === "archive" || action === "restore") {
      if (action === "archive") {
        await sql(
          `UPDATE creators
           SET is_archived = TRUE,
               archived_at = NOW(),
               archived_by = $3,
               updated_at = NOW()
           WHERE workspace_id = $1 AND id = ANY($2)`,
          [workspaceId, creatorIds, archivedBy],
        );
      } else {
        await sql(
          `UPDATE creators
           SET is_archived = FALSE,
               archived_at = NULL,
               archived_by = NULL,
               updated_at = NOW()
           WHERE workspace_id = $1 AND id = ANY($2)`,
          [workspaceId, creatorIds],
        );
      }

      return Response.json({
        success: true,
        data: { updatedCount: creatorIds.length },
      });
    }

    if (action === "addLabels" || action === "removeLabels") {
      const labels = normalizeLabels(payload?.labels);
      if (labels.length === 0) {
        return Response.json(
          {
            success: false,
            error: { code: "MISSING_LABELS", message: "labels が必要です" },
          },
          { status: 400 },
        );
      }

      if (action === "addLabels") {
        await sql(
          `UPDATE creators
           SET labels = (
             SELECT ARRAY(
               SELECT DISTINCT x
               FROM unnest(COALESCE(creators.labels, '{}'::text[]) || $2::text[]) AS x
               WHERE x IS NOT NULL AND x <> ''
               ORDER BY x
             )
           ),
           updated_at = now()
           WHERE workspace_id = $3 AND id = ANY($1)`,
          [creatorIds, labels, workspaceId],
        );
      } else {
        await sql(
          `UPDATE creators
           SET labels = (
             SELECT ARRAY(
               SELECT x
               FROM unnest(COALESCE(creators.labels, '{}'::text[])) AS x
               WHERE x IS NOT NULL AND x <> ''
                 AND NOT (x = ANY($2::text[]))
               ORDER BY x
             )
           ),
           updated_at = now()
           WHERE workspace_id = $3 AND id = ANY($1)`,
          [creatorIds, labels, workspaceId],
        );
      }

      return Response.json({
        success: true,
        data: { updatedCount: creatorIds.length },
      });
    }

    if (action === "addToList" || action === "removeFromList") {
      await ensureListsSchema();

      const listId = Number(payload?.listId);
      if (!Number.isFinite(listId) || listId <= 0) {
        return Response.json(
          {
            success: false,
            error: { code: "INVALID_LIST_ID", message: "listId が不正です" },
          },
          { status: 400 },
        );
      }

      // ✅ ensure list is in workspace
      const listOk = await sql(
        `SELECT id FROM lists WHERE id = $1 AND workspace_id = $2 LIMIT 1`,
        [listId, workspaceId],
      );
      if (!listOk.length) {
        return Response.json(
          {
            success: false,
            error: {
              code: "LIST_NOT_FOUND",
              message: "リストが見つかりません",
            },
          },
          { status: 404 },
        );
      }

      if (action === "addToList") {
        // ✅ workspace内のcreatorだけを対象にする（JOIN漏れ禁止）
        await sql(
          `INSERT INTO list_creators (
             list_id,
             creator_id,
             workspace_id,
             status,
             created_at,
             updated_at,
             last_updated_via
           )
           SELECT $1, c.id, $2, 'unreviewed', now(), now(), 'bulk'
           FROM creators c
           WHERE c.workspace_id = $2
             AND c.id = ANY($3::bigint[])
           ON CONFLICT (list_id, creator_id)
           DO UPDATE SET updated_at = now(), last_updated_via = 'bulk', workspace_id = EXCLUDED.workspace_id`,
          [listId, workspaceId, creatorIds],
        );
      } else {
        await sql(
          `DELETE FROM list_creators
           WHERE workspace_id = $1
             AND list_id = $2
             AND creator_id = ANY($3::bigint[])`,
          [workspaceId, listId, creatorIds],
        );
      }

      return Response.json({
        success: true,
        data: { updatedCount: creatorIds.length },
      });
    }

    return Response.json(
      {
        success: false,
        error: { code: "INVALID_ACTION", message: "action が不正です" },
      },
      { status: 400 },
    );
  } catch (error) {
    console.error("POST /api/creators/bulk error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATORS_BULK_FAILED",
          message: error?.message || "一括操作に失敗しました",
        },
      },
      { status: 500 },
    );
  }
}
