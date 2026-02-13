import sql from "@/app/api/utils/sql";
import { releaseRunReservation } from "@/app/api/history/billing/runReservation";
import { finalizeManualRegisterInternal } from "@/app/api/cron/finalize-manual-register/route.js";
import { handleInstagramRegistration } from "@/app/api/creators/manual/handlers/instagramHandler";
import { handleYouTubeRegistration } from "@/app/api/creators/manual/handlers/youtubeHandler";
import { handleXRegistration } from "@/app/api/creators/manual/handlers/xHandler";
import { handleTikTokRegistration } from "@/app/api/creators/manual/handlers/tiktokHandler";

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function safeInt(v, fallback = 0) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return n;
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

function uniqueNonEmptyStrings(values) {
  const seen = new Set();
  const out = [];
  for (const v of Array.isArray(values) ? values : []) {
    const s = String(v || "").trim();
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

async function mergeManualJobPayload({ runId, workspaceId, patch }) {
  await sql(
    `UPDATE search_runs
     SET job_payload = jsonb_set(
           COALESCE(job_payload, '{}'::jsonb),
           '{manual}',
           COALESCE(job_payload->'manual', '{}'::jsonb) || $3::jsonb,
           true
         ),
         job_updated_at = now()
     WHERE id = $1 AND workspace_id = $2`,
    [runId, workspaceId, JSON.stringify(patch || {})]
  );
}

async function markManualRunFailed({ runId, workspaceId, message, reason }) {
  const safeMessage = String(message || "manual process failed").slice(0, 4000);
  try {
    await releaseRunReservation({
      runId,
      workspaceId,
      billingScope: "creators",
      reason:
        safeString(reason || "manual_process_failed") ||
        "manual_process_failed",
    });
  } catch (releaseErr) {
    console.error(
      "process-manual-register-run: release reservation failed",
      releaseErr
    );
  }

  await sql(
    `UPDATE search_runs
     SET status = 'failed',
         error_message = $1,
         job_completed_at = COALESCE(job_completed_at, now()),
         job_updated_at = now()
     WHERE id = $2
       AND workspace_id = $3
       AND status <> 'saved'
       AND status <> 'saved_with_warnings'`,
    [safeMessage, runId, workspaceId]
  );

  try {
    await mergeManualJobPayload({
      runId,
      workspaceId,
      patch: {
        phase: "failed",
        processError: safeMessage,
      },
    });
  } catch (e) {
    console.error(
      "process-manual-register-run: failed to patch manual phase",
      e
    );
  }
}

async function runPlatformHandler({
  platform,
  workspaceId,
  inputs,
  runId,
  request,
}) {
  const body = {
    skipPrepare: true,
    runId,
    deferQueue: false,
    deferProcessKick: true,
  };

  if (platform === "instagram") {
    return handleInstagramRegistration({ workspaceId, inputs, body, request });
  }
  if (platform === "youtube") {
    return handleYouTubeRegistration({ workspaceId, inputs, body, request });
  }
  if (platform === "x") {
    return handleXRegistration({ workspaceId, inputs, body, request });
  }
  if (platform === "tiktok") {
    return handleTikTokRegistration({ workspaceId, inputs, body, request });
  }
  return Response.json(
    {
      success: false,
      error: {
        code: "INVALID_PLATFORM",
        message: `unsupported platform: ${platform}`,
      },
    },
    { status: 400 }
  );
}

async function maybeFinalizeWhenNoSuccess({ request, runId, successCount }) {
  if (Number(successCount || 0) > 0) return null;

  const res = await finalizeManualRegisterInternal({
    request,
    runId,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  return {
    ok: res.ok,
    status: res.status,
    body: json,
  };
}

async function handleProcessManualRegisterRun({
  request,
  skipAuth = false,
  bodyOverride = null,
}) {
  if (!skipAuth) {
    const expected = normalizeCronSecret(process.env.CRON_SECRET);
    if (!expected) {
      return Response.json(
        { error: "CRON_SECRET is not set" },
        { status: 500 }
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
    `SELECT id, workspace_id, search_type, status, job_payload
     FROM search_runs
     WHERE id = $1
     LIMIT 1`,
    [runId]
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
  if (searchType !== "manual_register") {
    return Response.json(
      {
        ok: true,
        runId,
        workspaceId,
        skipped: true,
        reason: `search_type must be manual_register, got ${searchType}`,
      },
      { status: 200 }
    );
  }

  const st = safeString(run.status).toLowerCase().trim();
  if (st === "saved" || st === "saved_with_warnings" || st === "failed") {
    return Response.json({
      ok: true,
      runId,
      workspaceId,
      skipped: true,
      reason: `status=${st}`,
    });
  }

  if (st !== "queued" && st !== "saving") {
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
  const manual =
    jobPayload.manual && typeof jobPayload.manual === "object"
      ? jobPayload.manual
      : {};

  const platform = safeString(manual.platform || "").toLowerCase();
  const inputs = uniqueNonEmptyStrings(manual.inputs);
  const phase = safeString(manual.phase).toLowerCase();

  if (!platform) {
    await markManualRunFailed({
      runId,
      workspaceId,
      message: "manual.platform が欠けているため処理できません",
      reason: "missing_platform",
    });
    return Response.json(
      {
        ok: false,
        runId,
        workspaceId,
        error: "missing_platform",
      },
      { status: 500 }
    );
  }

  if (!inputs.length) {
    await markManualRunFailed({
      runId,
      workspaceId,
      message: "manual.inputs が空のため処理できません",
      reason: "missing_inputs",
    });
    return Response.json(
      {
        ok: false,
        runId,
        workspaceId,
        error: "missing_inputs",
      },
      { status: 500 }
    );
  }

  if (phase === "inputs_processed" || phase === "done") {
    return Response.json({
      ok: true,
      runId,
      workspaceId,
      skipped: true,
      reason: `phase=${phase}`,
    });
  }

  try {
    await mergeManualJobPayload({
      runId,
      workspaceId,
      patch: {
        phase: "processing_inputs",
      },
    });
  } catch (e) {
    console.error(
      "process-manual-register-run: failed to mark processing_inputs",
      e
    );
  }

  let res;
  try {
    res = await runPlatformHandler({
      platform,
      workspaceId,
      inputs,
      runId,
      request,
    });
  } catch (e) {
    await markManualRunFailed({
      runId,
      workspaceId,
      message: e?.message || "manual handler failed",
      reason: "handler_exception",
    });
    return Response.json(
      {
        ok: false,
        runId,
        workspaceId,
        error: e?.message || "manual handler failed",
      },
      { status: 500 }
    );
  }

  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  if (!res.ok || json?.success === false) {
    const message =
      json?.error?.message ||
      json?.error ||
      json?.message ||
      `manual handler failed with status=${res.status}`;
    await markManualRunFailed({
      runId,
      workspaceId,
      message,
      reason: "handler_response_error",
    });
    return Response.json(
      {
        ok: false,
        runId,
        workspaceId,
        error: message,
      },
      { status: 500 }
    );
  }

  const summary =
    json?.data?.summary && typeof json.data.summary === "object"
      ? json.data.summary
      : {};
  const successCount = safeInt(
    summary.successCount,
    Array.isArray(json?.data?.results)
      ? json.data.results.filter((r) => r && r.success).length
      : 0
  );
  const failedCount = safeInt(
    summary.failedCount,
    Array.isArray(json?.data?.results)
      ? json.data.results.filter((r) => !r || !r.success).length
      : 0
  );

  try {
    await mergeManualJobPayload({
      runId,
      workspaceId,
      patch: {
        phase: "inputs_processed",
        acceptedCount: safeInt(summary.acceptedCount, inputs.length),
        successCount,
        failedCount,
      },
    });
  } catch (e) {
    console.error(
      "process-manual-register-run: failed to mark inputs_processed",
      e
    );
  }

  const finalize = await maybeFinalizeWhenNoSuccess({
    request,
    runId,
    successCount,
  });

  return Response.json({
    ok: true,
    runId,
    workspaceId,
    platform,
    phase: "inputs_processed",
    summary: {
      acceptedCount: safeInt(summary.acceptedCount, inputs.length),
      successCount,
      failedCount,
    },
    finalize,
  });
}

export async function processManualRegisterRunInternal({ request, runId }) {
  return handleProcessManualRegisterRun({
    request,
    skipAuth: true,
    bodyOverride: { runId },
  });
}

export async function POST(request) {
  return handleProcessManualRegisterRun({ request, skipAuth: false });
}