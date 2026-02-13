import sql from "@/app/api/utils/sql";
import { ingestRun } from "@/app/api/history/ingest";
import { validateApifyToken } from "@/app/api/search-influencers/validation";
import { buildInstagramCreators } from "@/app/api/search-influencers/creators/buildInstagramCreators";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

// Replay / repair: search_runs に保存されている results / creators を使って ingest を再実行する
// - creators が空の場合、可能なら Apify を使って creators を再構築してから ingest する
export async function POST(request, { params }) {
  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;
  const workspaceIdFromCtx = ctx.workspaceId;
  const rawId = params?.id;
  const runId = Number(rawId);

  if (!rawId || Number.isNaN(runId) || runId <= 0) {
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_RUN_ID",
          message: "有効な runId ではありません。",
        },
      },
      { status: 400 },
    );
  }

  let runRow;
  try {
    const rows = await sql(
      `SELECT id, workspace_id, search_type, search_query, results, creators, created_at, job_payload
       FROM search_runs
       WHERE id = $1`,
      [runId],
    );

    if (!rows.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "RUN_NOT_FOUND",
            message: "指定された run が見つかりません。",
          },
        },
        { status: 404 },
      );
    }

    runRow = rows[0];
  } catch (e) {
    console.error("Failed to load run for repair", e);
    return Response.json(
      {
        success: false,
        error: {
          code: "DB_ERROR",
          message: e?.message || "run の取得に失敗しました。",
        },
      },
      { status: 500 },
    );
  }

  const workspaceId = Number(runRow.workspace_id);
  if (!Number.isFinite(workspaceId) || workspaceId <= 0) {
    console.error("Repair: invalid workspaceId", { runId, workspaceId });
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_WORKSPACE_ID",
          message: "workspaceId を特定できませんでした。",
        },
      },
      { status: 500 },
    );
  }
  if (Number(workspaceId) !== Number(workspaceIdFromCtx)) {
    return Response.json(
      {
        success: false,
        error: {
          code: "FORBIDDEN",
          message: "この run にはアクセスできません。",
        },
      },
      { status: 403 },
    );
  }

  // いったん saving にして観測しやすくする
  try {
    await sql(
      `UPDATE search_runs
       SET status = 'saving',
           error_message = NULL,
           job_updated_at = now()
       WHERE id = $1 AND workspace_id = $2`,
      [runId, workspaceId],
    );
  } catch (e) {
    // ignore
  }

  const type = safeString(runRow.search_type || "account");
  const query = safeString(runRow.search_query || "");
  const results = Array.isArray(runRow.results) ? runRow.results : [];
  let creators = Array.isArray(runRow.creators) ? runRow.creators : [];

  // --- NEW: creators が空なら、Instagram の場合は Apify でプロフィールを再取得して creators を再構築
  // これにより、過去に [phase=build_creators_failed] で creators が空になった run でも復旧できる。
  const jobPayload =
    runRow.job_payload && typeof runRow.job_payload === "object"
      ? runRow.job_payload
      : null;

  const platformRaw = safeString(jobPayload?.platform || "").toLowerCase();
  const platform = platformRaw || null;

  if (!platform) {
    return Response.json(
      {
        success: false,
        error: {
          code: "PLATFORM_MISSING",
          message:
            "この run には platform 情報が保存されていないため repair できません（課金単価の事故防止）。",
        },
      },
      { status: 400 },
    );
  }

  if (creators.length === 0 && platform === "instagram" && results.length > 0) {
    const tokenValidation = validateApifyToken();
    if (tokenValidation.valid) {
      try {
        creators = await buildInstagramCreators(
          results,
          platform,
          tokenValidation.token,
          workspaceId,
          {
            forceFetchAll: true,
            chunkSize: 50,
          },
        );
      } catch (e) {
        console.error("Repair: failed to rebuild Instagram creators", e);
        // ここは復旧のベストエフォートなので、失敗しても ingest は継続（existing creators=[] のまま）
      }
    } else {
      console.error("Repair: APIFY token missing, cannot rebuild creators");
    }
  }

  try {
    const out = await ingestRun({
      runId,
      workspaceId,
      platform, // do NOT infer inside ingest (pricing safety)
      type,
      query,
      results,
      creators,
      createdAt: runRow.created_at || null,
    });

    return Response.json({
      success: true,
      data: {
        runId,
        status: "repaired",
        warningsCount: Array.isArray(out?.warnings) ? out.warnings.length : 0,
      },
    });
  } catch (e) {
    console.error("Repair failed", e);
    return Response.json(
      {
        success: false,
        error: {
          code: "REPAIR_FAILED",
          message: e?.message || "repair に失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
