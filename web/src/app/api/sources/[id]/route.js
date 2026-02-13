import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import localizeErrorMessageJa from "@/app/api/utils/localizeErrorMessageJa";

// GET /api/sources/:id
// 単一 Source(run) の概要 + コンテンツ統計
export async function GET(request, { params: { id } }) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const runId = Number(id);
    if (!runId || Number.isNaN(runId)) {
      return Response.json(
        {
          success: false,
          error: { code: "INVALID_ID", message: "無効な ID です" },
        },
        { status: 400 },
      );
    }

    const query = `WITH run_platforms AS (
        SELECT run_id, MIN(platform) AS platform
        FROM run_posts
        WHERE workspace_id = $2
        GROUP BY run_id
      ),
      run_content_stats AS (
        SELECT
          cs.source_id AS run_id,
          COUNT(*) AS total_contents,
          COUNT(*) FILTER (WHERE rp.deleted_at IS NULL AND (rp.media_status IS NULL OR rp.media_status = 'kept')) AS active_count,
          COUNT(*) FILTER (WHERE rp.deleted_at IS NOT NULL) AS tombstone_count,
          COUNT(*) FILTER (WHERE rp.media_status = 'deleted') AS media_deleted_count
        FROM content_sources cs
        JOIN run_posts rp ON rp.id = cs.content_id
        WHERE cs.source_id = $1 AND cs.workspace_id = $2 AND rp.workspace_id = $2
        GROUP BY cs.source_id
      )
      SELECT
        sr.id,
        sr.source_id AS "sourceId",
        sr.search_type AS "searchType",
        sr.search_query AS "searchQuery",
        sr.created_at AS "createdAt",
        jsonb_array_length(sr.results) AS "resultsCount",
        jsonb_array_length(sr.creators) AS "creatorsCount",
        (sr.results IS NOT NULL AND jsonb_array_length(sr.results) > 0) AS "hasResults",
        (sr.creators IS NOT NULL AND jsonb_array_length(sr.creators) > 0) AS "hasCreators",
        rp.platform,
        COALESCE(cs.total_contents, 0)      AS "contentCount",
        COALESCE(cs.active_count, 0)        AS "activeCount",
        COALESCE(cs.tombstone_count, 0)     AS "tombstoneCount",
        COALESCE(cs.media_deleted_count, 0) AS "mediaDeletedCount",
        sr.status AS "status",
        sr.error_message AS "errorMessage"
      FROM search_runs sr
      LEFT JOIN run_platforms rp ON rp.run_id = sr.id
      LEFT JOIN run_content_stats cs ON cs.run_id = sr.id
      WHERE sr.id = $1 
        AND sr.workspace_id = $2`;

    const rows = await sql(query, [runId, workspaceId]);
    if (!rows.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "SOURCE_NOT_FOUND",
            message: "Source が見つかりません",
          },
        },
        { status: 404 },
      );
    }

    const source = rows[0] || {};
    return Response.json({
      success: true,
      data: {
        source: {
          ...source,
          errorMessage:
            localizeErrorMessageJa(source?.errorMessage, {
              fallbackGeneric: true,
            }) || null,
        },
      },
    });
  } catch (error) {
    console.error("GET /api/sources/:id error:", error);
    const message =
      localizeErrorMessageJa(error?.message, { fallbackGeneric: true }) ||
      "Source の取得に失敗しました。";
    return Response.json(
      {
        success: false,
        error: {
          code: "SOURCE_GET_FAILED",
          message,
        },
      },
      { status: 500 },
    );
  }
}
