import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { validateCreateRequest, parseLimit } from "./validation";
import { checkRecentDuplicate } from "./deduplication";
import { ingestRun } from "./ingest";
import { getVisibleStatusesArray } from "@/app/api/utils/historyStatuses";
import localizeErrorMessageJa from "@/app/api/utils/localizeErrorMessageJa";

// List recent search runs
export async function GET(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const { searchParams } = new URL(request.url);
    const limit = parseLimit(searchParams);

    // ✅ BLOCKED を UI から完全に除外（配列バインドで安全に実装）
    // 許可ステータスは historyStatuses.js で一元管理
    const visibleStatuses = getVisibleStatusesArray();
    const rows = await sql(
      `SELECT
              sr.id,
              sr.search_type,
              sr.search_query,
              sr.created_at,
              -- DB 上の source_id は NULL の run があるため、表示用に補完した値も返す
              sr.source_id AS source_id_raw,
              COALESCE(sr.source_id, sm.id) AS source_id,
              COALESCE(
                sb.platform,
                NULLIF(LOWER(sr.job_payload->'manual'->>'platform'), ''),
                NULLIF(LOWER(sr.job_payload->>'platform'), ''),
                sm.platform
              ) AS platform,
              sr.status,
              sr.error_message,
              sr.creators_billable_count,
              jsonb_array_length(sr.results) AS results_count,
              jsonb_array_length(sr.creators) AS creators_count
       FROM search_runs sr
       -- まずは search_runs.source_id による通常 JOIN
       LEFT JOIN sources sb ON sb.id = sr.source_id AND sb.workspace_id = sr.workspace_id
       -- source_id が NULL の run 向けに、job_payload.platform + (type/query) で sources を再解決
       LEFT JOIN sources sm
         ON sm.workspace_id = sr.workspace_id
        AND sm.platform = COALESCE(
          sb.platform,
          NULLIF(LOWER(sr.job_payload->'manual'->>'platform'), ''),
          NULLIF(LOWER(sr.job_payload->>'platform'), '')
        )
        AND sm.search_type = sr.search_type
        AND sm.search_query = sr.search_query
       WHERE sr.workspace_id = $2
         AND sr.status = ANY($3::text[])
       ORDER BY sr.created_at DESC
       LIMIT $1`,
      [limit, workspaceId, visibleStatuses],
    );

    // ✅ manual_register の一覧表示用 counts を補正する
    // - creators_count: creators_billable_count を優先。無ければ run_creators を数える
    // - results_count: manual_register は投稿件数表示対象外として 0 固定
    const manualRunsNeedingFallback = (rows || [])
      .filter((r) => String(r?.search_type || "") === "manual_register")
      .filter((r) => r?.creators_billable_count == null)
      .map((r) => Number(r?.id))
      .filter((x) => Number.isFinite(x) && x > 0);

    let manualCreatorCountsByRunId = new Map();
    if (manualRunsNeedingFallback.length > 0) {
      const countRows = await sql(
        `SELECT run_id, COUNT(*)::int AS count
         FROM run_creators
         WHERE workspace_id = $1
           AND run_id = ANY($2)
         GROUP BY run_id`,
        [workspaceId, manualRunsNeedingFallback],
      );
      manualCreatorCountsByRunId = new Map(
        (countRows || []).map((r) => [Number(r.run_id), Number(r.count || 0)]),
      );
    }

    // camelCase も併せて返す（フロントでの参照揺れ対策）
    const normalized = rows.map((r) => {
      const isManual = String(r?.search_type || "") === "manual_register";

      const billable =
        r?.creators_billable_count != null
          ? Number(r.creators_billable_count)
          : null;
      const creatorsCount = isManual
        ? billable != null
          ? billable
          : manualCreatorCountsByRunId.get(Number(r.id)) || 0
        : r?.creators_count;

      const resultsCount = isManual ? 0 : r?.results_count;

      // ✅ manual_register は Source:— にしたいので、表示上は常に null
      const sourceIdForUi = isManual ? null : (r?.source_id ?? null);
      const localizedErrorMessage = localizeErrorMessageJa(r?.error_message, {
        fallbackGeneric: true,
      });

      return {
        ...r,
        source_id_raw: isManual ? null : (r?.source_id_raw ?? null),
        source_id: sourceIdForUi,
        sourceId: sourceIdForUi,
        platform: r?.platform ?? null,
        error_message: localizedErrorMessage || null,
        creators_count: creatorsCount,
        results_count: resultsCount,
      };
    });

    return Response.json({ runs: normalized });
  } catch (error) {
    console.error("History list error:", error);
    const message =
      localizeErrorMessageJa(error?.message, { fallbackGeneric: true }) ||
      "履歴の取得に失敗しました";
    return Response.json(
      { error: message },
      { status: 500 },
    );
  }
}

// Create a new search run
export async function POST(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const body = await request.json();
    const {
      type,
      query,
      results,
      creators = [],
      createdAt,
      platform,
    } = body || {};

    // Validate request
    const validation = validateCreateRequest(body);
    if (!validation.valid) {
      return Response.json({ error: validation.error }, { status: 400 });
    }

    // Check for recent duplicates
    const duplicateCheck = await checkRecentDuplicate(workspaceId, type, query);
    if (duplicateCheck.isDuplicate) {
      return Response.json(duplicateCheck.run);
    }

    const out = await ingestRun({
      runId: null,
      workspaceId,
      platform, // REQUIRED: do NOT infer inside ingest (pricing safety)
      type,
      query,
      results,
      creators,
      createdAt,
    });

    return Response.json({
      id: out.runId,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("History create error:", error);
    const message =
      localizeErrorMessageJa(error?.message, { fallbackGeneric: true }) ||
      "履歴の保存に失敗しました";
    return Response.json(
      { error: message },
      { status: 500 },
    );
  }
}
