import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { getVisibleStatusesArray } from "@/app/api/utils/historyStatuses";
import localizeErrorMessageJa from "@/app/api/utils/localizeErrorMessageJa";

// GET /api/sources
// search_runs ベースの Source 一覧API（ログ閲覧専用）
// query:
// - page, pageSize(max 100)
// - platform(optional)
// - status(optional, 現在は search_runs.status に存在するがフィルタは任意)
// - dateFrom/dateTo(optional)
// - search（search_type / search_query 部分一致）
// - sort(default executed_desc)
//   - executed_desc/asc（created_at）
//   - content_count_desc（content_sources 件数）
// すべての sort に sr.id DESC をタイブレークとして付与
export async function GET(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const { searchParams } = new URL(request.url);

    const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
    const pageSizeRaw = parseInt(searchParams.get("pageSize") || "20", 10);
    const pageSize = Math.min(Math.max(pageSizeRaw || 20, 1), 100);
    const offset = (page - 1) * pageSize;

    const platform = (searchParams.get("platform") || "").trim();
    const status = (searchParams.get("status") || "").trim(); // いまは受け取るだけで where には使わない
    const search = (searchParams.get("search") || "").trim();
    const dateFrom = (searchParams.get("dateFrom") || "").trim();
    const dateTo = (searchParams.get("dateTo") || "").trim();
    const sort = (searchParams.get("sort") || "executed_desc").trim();

    const whereClauses = [];
    const values = [];
    let p = 1;

    // Always scope by workspace
    whereClauses.push(`sr.workspace_id = $${p}`);
    values.push(workspaceId);
    p += 1;

    // ✅ BLOCKED を UI から完全に除外（配列バインドで安全に実装）
    const visibleStatuses = getVisibleStatusesArray();
    whereClauses.push(`sr.status = ANY($${p}::text[])`);
    values.push(visibleStatuses);
    p += 1;

    if (search) {
      whereClauses.push(
        "(LOWER(sr.search_type) LIKE LOWER($" +
          p +
          ") OR LOWER(sr.search_query) LIKE LOWER($" +
          p +
          "))",
      );
      values.push(`%${search}%`);
      p += 1;
    }

    if (dateFrom) {
      const fromDate = new Date(dateFrom);
      if (!Number.isNaN(fromDate.getTime())) {
        whereClauses.push("sr.created_at >= $" + p);
        values.push(fromDate);
        p += 1;
      }
    }

    if (dateTo) {
      const toDate = new Date(dateTo);
      if (!Number.isNaN(toDate.getTime())) {
        // 日付指定の最終時刻まで含める
        toDate.setHours(23, 59, 59, 999);
        whereClauses.push("sr.created_at <= $" + p);
        values.push(toDate);
        p += 1;
      }
    }

    if (platform) {
      // run_posts から集約した platform でフィルタ
      whereClauses.push("rp.platform = $" + p);
      values.push(platform);
      p += 1;
    }

    const whereSql = whereClauses.length
      ? `WHERE ${whereClauses.join(" AND ")}`
      : "";

    let orderBy;
    switch (sort) {
      case "executed_asc":
        orderBy = "sr.created_at ASC, sr.id DESC";
        break;
      case "content_count_desc":
        orderBy = "COALESCE(cc.content_count, 0) DESC, sr.id DESC";
        break;
      case "executed_desc":
      default:
        orderBy = "sr.created_at DESC, sr.id DESC";
        break;
    }

    const listQuery = `WITH run_content_counts AS (
        SELECT source_id AS run_id, COUNT(*) AS content_count
        FROM content_sources
        WHERE workspace_id = $1
        GROUP BY source_id
      ),
      run_platforms AS (
        SELECT run_id, MIN(platform) AS platform
        FROM run_posts
        WHERE workspace_id = $1
        GROUP BY run_id
      )
      SELECT
        sr.id,
        sr.source_id AS "sourceId", // NEW: stable source identifier (FK to sources)
        sr.search_type AS "searchType",
        sr.search_query AS "searchQuery",
        sr.created_at AS "createdAt",
        jsonb_array_length(sr.results) AS "resultsCount",
        jsonb_array_length(sr.creators) AS "creatorsCount",
        COALESCE(cc.content_count, 0) AS "contentCount",
        rp.platform,
        sr.status AS "status"
      FROM search_runs sr
      LEFT JOIN run_content_counts cc ON cc.run_id = sr.id
      LEFT JOIN run_platforms rp ON rp.run_id = sr.id
      ${whereSql}
      ORDER BY ${orderBy}
      LIMIT $${p} OFFSET $${p + 1}`;

    const countQuery = `WITH run_platforms AS (
        SELECT run_id, MIN(platform) AS platform
        FROM run_posts
        WHERE workspace_id = $1
        GROUP BY run_id
      )
      SELECT COUNT(*)::bigint AS count
      FROM search_runs sr
      LEFT JOIN run_platforms rp ON rp.run_id = sr.id
      ${whereSql}`;

    const [rows, countRows] = await sql.transaction((txn) => [
      txn(listQuery, [...values, pageSize, offset]),
      txn(countQuery, values),
    ]);

    const total = Number(countRows?.[0]?.count || 0);

    return Response.json({
      success: true,
      data: {
        items: rows,
        total,
        page,
        pageSize,
      },
    });
  } catch (error) {
    console.error("GET /api/sources error:", error);
    const message =
      localizeErrorMessageJa(error?.message, { fallbackGeneric: true }) ||
      "Source 一覧の取得に失敗しました。";
    return Response.json(
      {
        success: false,
        error: {
          code: "SOURCES_LIST_FAILED",
          message,
        },
      },
      { status: 500 },
    );
  }
}
