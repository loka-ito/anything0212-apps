import sql from "@/app/api/utils/sql";
import { requireAdmin } from "@/app/api/utils/adminGuard";
import localizeErrorMessageJa from "@/app/api/utils/localizeErrorMessageJa";

// GET /api/admin/runs
// Query:
// - status (default: failed)  ※ status=all の場合は絞り込み無し
// - page (default: 1)
// - pageSize (default: 50, max 200)
// - q (optional: runId or apify_run_id partial match)
export async function GET(request) {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  try {
    const { searchParams } = new URL(request.url);

    const statusRaw = (searchParams.get("status") || "failed").trim();
    const status = statusRaw === "all" ? "" : statusRaw;

    const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
    const pageSizeRaw = parseInt(searchParams.get("pageSize") || "50", 10);
    const pageSize = Math.min(Math.max(pageSizeRaw || 50, 1), 200);
    const offset = (page - 1) * pageSize;

    const q = (searchParams.get("q") || "").trim();

    const whereClauses = [];
    const values = [];
    let p = 1;

    if (status) {
      whereClauses.push(`sr.status = $${p}`);
      values.push(status);
      p += 1;
    }

    if (q) {
      const n = Number(q);
      if (Number.isFinite(n) && n > 0) {
        whereClauses.push(`sr.id = $${p}`);
        values.push(n);
        p += 1;
      } else {
        whereClauses.push(
          `(sr.apify_run_id ILIKE $${p} OR sr.search_query ILIKE $${p})`,
        );
        values.push(`%${q}%`);
        p += 1;
      }
    }

    const whereSql = whereClauses.length
      ? `WHERE ${whereClauses.join(" AND ")}`
      : "";

    const listSql = `SELECT
        sr.id AS "runId",
        sr.workspace_id AS "workspaceId",
        w.name AS "workspaceName",
        sr.search_type AS "searchType",
        sr.search_query AS "searchQuery",
        sr.status AS status,
        sr.apify_run_id AS "apifyRunId",
        sr.error_message AS "errorMessage",
        sr.created_at AS "createdAt",
        sr.job_started_at AS "jobStartedAt",
        sr.job_completed_at AS "jobCompletedAt",
        sr.job_updated_at AS "jobUpdatedAt",
        -- billing / audit (for admin visibility)
        COALESCE(
          NULLIF(sr.job_payload->>'platform', ''),
          NULLIF(sr.job_payload->'manual'->>'platform', '')
        ) AS platform,
        sr.posts_billable_count AS "postsBillableCount",
        sr.creators_billable_count AS "creatorsBillableCount",
        sr.credits_consumed AS "creditsConsumed",
        sr.billed_at AS "billedAt",
        sr.pricing_version AS "pricingVersion"
      FROM search_runs sr
      LEFT JOIN workspaces w ON w.id = sr.workspace_id
      ${whereSql}
      ORDER BY sr.created_at DESC, sr.id DESC
      LIMIT $${p} OFFSET $${p + 1}`;

    const countSql = `SELECT COUNT(*)::bigint AS count FROM search_runs sr ${whereSql}`;

    const [rows, countRows] = await sql.transaction((txn) => [
      txn(listSql, [...values, pageSize, offset]),
      txn(countSql, values),
    ]);

    const items = (rows || []).map((row) => ({
      ...row,
      errorMessage:
        localizeErrorMessageJa(row?.errorMessage, { fallbackGeneric: true }) ||
        null,
    }));

    const total = Number(countRows?.[0]?.count || 0);

    return Response.json({
      success: true,
      data: {
        items,
        total,
        page,
        pageSize,
      },
    });
  } catch (error) {
    console.error("GET /api/admin/runs failed", error);
    const message =
      localizeErrorMessageJa(error?.message, { fallbackGeneric: true }) ||
      "run 一覧の取得に失敗しました。";
    return Response.json(
      {
        success: false,
        error: {
          code: "ADMIN_RUNS_LIST_FAILED",
          message,
        },
      },
      { status: 500 },
    );
  }
}
