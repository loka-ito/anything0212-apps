import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import localizeErrorMessageJa from "@/app/api/utils/localizeErrorMessageJa";

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

export async function GET(request, { params }) {
  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;

  const workspaceId = ctx.workspaceId;
  const rawRunId = params?.runId;
  const runId = Number(rawRunId);

  if (!rawRunId || Number.isNaN(runId) || runId <= 0) {
    return Response.json(
      {
        success: false,
        runId: null,
        saved: false,
        status: "failed",
        historyError: "runId が不正です",
      },
      { status: 400 },
    );
  }

  let runRow;
  try {
    const rows = await sql(
      `SELECT id, status, error_message, apify_run_id, job_payload, job_started_at, job_updated_at, job_completed_at
       FROM search_runs
       WHERE id = $1
         AND workspace_id = $2`,
      [runId, workspaceId],
    );

    if (!rows.length) {
      return Response.json(
        {
          success: false,
          runId,
          saved: false,
          status: "failed",
          historyError: "対象の実行履歴が見つかりません",
        },
        { status: 404 },
      );
    }

    runRow = rows[0];
  } catch (e) {
    console.error("Failed to load search_run", e);
    return Response.json(
      {
        success: false,
        runId,
        saved: false,
        status: "failed",
        historyError: "実行履歴の取得に失敗しました",
      },
      { status: 500 },
    );
  }

  const statusRaw = safeString(runRow.status || "running").toLowerCase();
  const status = statusRaw === "succeeded" ? "saved" : statusRaw;

  const saved = status === "saved" || status === "saved_with_warnings";
  const localizedError =
    localizeErrorMessageJa(runRow.error_message, { fallbackGeneric: true }) ||
    null;

  return Response.json({
    success: true,
    runId,
    saved,
    status,
    historyError: status === "failed" ? localizedError || "処理に失敗しました" : null,
    warningMessage: status === "saved_with_warnings" ? localizedError : null,
    errorMessage: localizedError,
    apifyRunId: runRow.apify_run_id || null,
    jobStartedAt: runRow.job_started_at || null,
    jobUpdatedAt: runRow.job_updated_at || null,
    jobCompletedAt: runRow.job_completed_at || null,
  });
}
