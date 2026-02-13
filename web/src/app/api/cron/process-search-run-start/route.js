import sql from "@/app/api/utils/sql";
import {
  releaseRunReservation,
  getRunReservation,
} from "@/app/api/history/billing/runReservation";
import { validateApifyToken } from "@/app/api/search-influencers/validation";
import { startActorRun } from "@/app/api/search-influencers/apify";
import {
  buildAdHocWebhooks,
  buildCandidates,
  getPublicBaseUrlFromRequest,
  notifyRunCompletionBestEffort,
} from "@/app/api/search-influencers/startHelpers";

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function safeInt(v, fallback = 0) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return n;
}

function nowIso() {
  return new Date().toISOString();
}

function normalizeCronSecret(v) {
  return String(v || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r?\n/g, "")
    .trim()
    .replace(/^['"]+|['"]+$/g, "");
}

function readCronSecret(request) {
  const x = normalizeCronSecret(request.headers.get("x-cron-secret"));
  if (x) return x;

  const h = request.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m && m[1] ? normalizeCronSecret(m[1]) : null;
}

async function markRunStartFailed({
  runId,
  workspaceId,
  message,
  reason,
  jobPayload,
}) {
  const safeMessage = String(message || "search start failed").slice(0, 4000);
  const nextJobPayload = {
    ...(jobPayload && typeof jobPayload === "object" ? jobPayload : {}),
    start: {
      ...((jobPayload && jobPayload.start) || {}),
      status: "failed",
      reason: safeString(reason || "start_failed") || "start_failed",
      message: safeMessage,
      failedAt: nowIso(),
    },
  };

  try {
    await releaseRunReservation({
      runId,
      workspaceId,
      billingScope: "posts",
      reason:
        safeString(reason || "search_start_failed") || "search_start_failed",
    });
  } catch (releaseErr) {
    console.error(
      "process-search-run-start: release reservation failed",
      releaseErr,
    );
  }

  try {
    await sql(
      `UPDATE search_runs
       SET status = 'failed',
           error_message = $1,
           job_payload = $2::jsonb,
           job_completed_at = COALESCE(job_completed_at, now()),
           job_updated_at = now()
       WHERE id = $3
         AND workspace_id = $4
         AND status <> 'saved'
         AND status <> 'saved_with_warnings'`,
      [safeMessage, JSON.stringify(nextJobPayload), runId, workspaceId],
    );
  } catch (e) {
    console.error("process-search-run-start: failed to mark run failed", e);
  }

  await notifyRunCompletionBestEffort({ runId, workspaceId });
}

async function handleProcessSearchRunStart({
  request,
  skipAuth = false,
  bodyOverride = null,
}) {
  if (!skipAuth) {
    const expected = normalizeCronSecret(process.env.CRON_SECRET);
    if (!expected) {
      return Response.json(
        { error: "CRON_SECRET is not set" },
        { status: 500 },
      );
    }

    const provided = readCronSecret(request);
    if (!provided || provided !== expected) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  let body = bodyOverride;
  if (body == null) {
    try {
      body = await request.json();
    } catch {
      body = null;
    }
  }

  const runId = safeInt(body?.runId, 0);
  if (!runId) {
    return Response.json({ error: "runId is required" }, { status: 400 });
  }

  const rows = await sql(
    `SELECT id, workspace_id, search_type, status, apify_run_id, job_payload
     FROM search_runs
     WHERE id = $1
     LIMIT 1`,
    [runId],
  );

  const run = rows?.[0] || null;
  if (!run) {
    return Response.json({ error: "run not found" }, { status: 404 });
  }

  const workspaceId = Number(run.workspace_id);
  if (!Number.isFinite(workspaceId) || workspaceId <= 0) {
    return Response.json({ error: "invalid workspace_id" }, { status: 500 });
  }

  const searchType = safeString(run.search_type).trim();
  if (!searchType || searchType === "manual_register") {
    return Response.json(
      {
        ok: true,
        runId,
        workspaceId,
        skipped: true,
        reason: `unsupported search_type: ${searchType || "unknown"}`,
      },
      { status: 200 },
    );
  }

  if (safeString(run.apify_run_id).trim()) {
    return Response.json({
      ok: true,
      runId,
      workspaceId,
      skipped: true,
      reason: "already_started",
      apifyRunId: safeString(run.apify_run_id).trim(),
    });
  }

  const st = safeString(run.status).toLowerCase().trim();
  if (st === "failed" || st === "blocked" || st === "saved") {
    return Response.json({
      ok: true,
      runId,
      workspaceId,
      skipped: true,
      reason: `status=${st}`,
    });
  }

  if (st !== "queued" && st !== "running") {
    return Response.json({
      ok: true,
      runId,
      workspaceId,
      skipped: true,
      reason: `status=${st}`,
    });
  }

  const jobPayload =
    run.job_payload && typeof run.job_payload === "object"
      ? run.job_payload
      : {};

  const platform = safeString(
    jobPayload?.platform || "instagram",
  ).toLowerCase();
  const type = safeString(jobPayload?.type || searchType);
  const query = safeString(jobPayload?.query || "");
  const hashtagMode = safeString(jobPayload?.hashtagMode || "");
  const limitNum = safeInt(jobPayload?.limitNum, 0);

  let candidates = Array.isArray(jobPayload?.candidates)
    ? jobPayload.candidates
    : null;
  if (!candidates || candidates.length === 0) {
    try {
      candidates = buildCandidates({
        platform,
        type,
        query,
        limitNum,
        hashtagMode,
      });
    } catch (e) {
      await markRunStartFailed({
        runId,
        workspaceId,
        message: e?.message || "候補の構築に失敗しました",
        reason: "candidate_build_failed",
        jobPayload,
      });
      return Response.json({
        ok: false,
        runId,
        workspaceId,
        error: e?.message || "candidate_build_failed",
      });
    }
  }

  const tokenValidation = validateApifyToken();
  if (!tokenValidation.valid) {
    await markRunStartFailed({
      runId,
      workspaceId,
      message: tokenValidation.error || "Apify token missing",
      reason: "apify_token_missing",
      jobPayload,
    });
    return Response.json(
      {
        ok: false,
        runId,
        workspaceId,
        error: tokenValidation.error || "Apify token missing",
      },
      { status: tokenValidation.status || 400 },
    );
  }

  const baseUrl =
    safeString(jobPayload?.webhookBaseUrl).trim() ||
    getPublicBaseUrlFromRequest(request);
  const webhookBuild = buildAdHocWebhooks({ runId, baseUrl });
  if (!webhookBuild.ok) {
    await markRunStartFailed({
      runId,
      workspaceId,
      message: webhookBuild.error,
      reason: "webhook_setup_failed",
      jobPayload,
    });
    return Response.json(
      {
        ok: false,
        runId,
        workspaceId,
        error: webhookBuild.error,
      },
      { status: 500 },
    );
  }

  const reservation = await getRunReservation({
    runId,
    workspaceId,
    billingScope: "posts",
  });
  if (!reservation) {
    await markRunStartFailed({
      runId,
      workspaceId,
      message: "クレジット予約が見つからないため開始できませんでした",
      reason: "reservation_missing",
      jobPayload,
    });
    return Response.json(
      {
        ok: false,
        runId,
        workspaceId,
        error: "reservation_missing",
      },
      { status: 409 },
    );
  }

  const startAttempt = Math.max(0, safeInt(jobPayload?.start?.attempt, 0)) + 1;
  const startingPayload = {
    ...jobPayload,
    start: {
      ...(jobPayload?.start && typeof jobPayload.start === "object"
        ? jobPayload.start
        : {}),
      status: "starting",
      attempt: startAttempt,
      lastAttemptAt: nowIso(),
    },
  };

  try {
    await sql(
      `UPDATE search_runs
       SET status = 'running',
           job_payload = $1::jsonb,
           job_updated_at = now()
       WHERE id = $2
         AND workspace_id = $3
         AND apify_run_id IS NULL
         AND status IN ('queued','running')`,
      [JSON.stringify(startingPayload), runId, workspaceId],
    );
  } catch (e) {
    console.error("process-search-run-start: failed to mark running", e);
  }

  let apifyRunId = null;
  let usedCandidateIndex = 0;
  let lastStartError = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    try {
      apifyRunId = await startActorRun(
        String(candidate?.actorId || ""),
        candidate?.input || {},
        tokenValidation.token,
        { webhooks: webhookBuild.webhooks },
      );
      usedCandidateIndex = i;
      lastStartError = null;
      break;
    } catch (e) {
      lastStartError = e;
      console.error("process-search-run-start: apify start failed", {
        runId,
        candidateIndex: i,
        actorId: candidate?.actorId,
        message: e?.message || String(e),
      });
    }
  }

  if (!apifyRunId) {
    await markRunStartFailed({
      runId,
      workspaceId,
      message:
        lastStartError?.message ||
        "Apify APIエラー(起動): すべての候補で失敗しました",
      reason: "apify_start_failed",
      jobPayload: startingPayload,
    });
    return Response.json(
      {
        ok: false,
        runId,
        workspaceId,
        error:
          lastStartError?.message ||
          "Apify APIエラー(起動): すべての候補で失敗しました",
      },
      { status: 500 },
    );
  }

  const startedPayload = {
    ...startingPayload,
    candidateIndex: usedCandidateIndex,
    candidates,
    webhookBaseUrl: baseUrl,
    webhookTarget: webhookBuild.webhookTarget || null,
    start: {
      ...(startingPayload?.start && typeof startingPayload.start === "object"
        ? startingPayload.start
        : {}),
      status: "started",
      startedAt: nowIso(),
      actorId: candidates?.[usedCandidateIndex]?.actorId || null,
      actorRunId: apifyRunId,
    },
  };

  await sql(
    `UPDATE search_runs
     SET apify_run_id = $1,
         job_payload = $2::jsonb,
         status = 'running',
         error_message = NULL,
         job_updated_at = now()
     WHERE id = $3 AND workspace_id = $4`,
    [apifyRunId, JSON.stringify(startedPayload), runId, workspaceId],
  );

  return Response.json({
    ok: true,
    runId,
    workspaceId,
    status: "running",
    apifyRunId,
    candidateIndex: usedCandidateIndex,
    webhookTarget: webhookBuild.webhookTarget || null,
  });
}

export async function processSearchRunStartInternal({ request, runId }) {
  return handleProcessSearchRunStart({
    request,
    skipAuth: true,
    bodyOverride: { runId },
  });
}

export async function POST(request) {
  return handleProcessSearchRunStart({ request, skipAuth: false });
}
