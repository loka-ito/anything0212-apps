import sql from "@/app/api/utils/sql";
import { releaseRunReservation } from "@/app/api/history/billing/runReservation";
import { processApifyIngestInternal } from "@/app/api/cron/process-apify-ingest/route.js";
import { logError, logInfo, logWarn } from "@/app/api/utils/opsLogger";

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function safeJsonForLog(obj, maxLen = 2500) {
  try {
    const s = JSON.stringify(obj);
    if (s.length <= maxLen) return s;
    return s.slice(0, maxLen) + "...";
  } catch {
    return "[unserializable]";
  }
}

function nowIso() {
  return new Date().toISOString();
}

function getPageSizeFromEnv() {
  const raw = process.env.APIFY_INGEST_PAGE_SIZE;
  const n = Number(raw);
  if (Number.isFinite(n) && n >= 100 && n <= 5000) {
    return Math.floor(n);
  }
  return 1000;
}

function extractActorRunId(payload) {
  if (!payload || typeof payload !== "object") return null;

  const direct = payload.actorRunId || payload.actorRunID;
  if (direct) return safeString(direct).trim() || null;

  const eventData =
    payload.eventData && typeof payload.eventData === "object"
      ? payload.eventData
      : null;
  const fromEventData = eventData?.actorRunId || eventData?.actorRunID;
  if (fromEventData) return safeString(fromEventData).trim() || null;

  const resource =
    payload.resource && typeof payload.resource === "object"
      ? payload.resource
      : null;
  const resId = resource?.id;
  if (resId) return safeString(resId).trim() || null;

  return null;
}

function extractPayloadRunId(payload) {
  if (!payload || typeof payload !== "object") return null;
  const n = Number(payload.runId);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function extractEventType(payload) {
  const et = safeString(payload?.eventType).trim();
  return et ? et : null;
}

function extractResourceStatus(payload) {
  const resource =
    payload?.resource && typeof payload.resource === "object"
      ? payload.resource
      : null;
  const s = resource?.status;
  return safeString(s).toUpperCase() || null;
}

function extractResourceStatusMessage(payload) {
  const resource =
    payload?.resource && typeof payload.resource === "object"
      ? payload.resource
      : null;
  const m = resource?.statusMessage;
  return safeString(m).trim() || null;
}

function extractDatasetId(payload) {
  try {
    const id = payload?.resource?.defaultDatasetId || null;
    const s = id ? safeString(id).trim() : "";
    return s ? s : null;
  } catch {
    return null;
  }
}

async function markRunFailed(runId, workspaceId, message) {
  const msg = String(message || "Failed").slice(0, 4000);
  try {
    try {
      await releaseRunReservation({
        runId,
        workspaceId,
        billingScope: "posts",
        reason: "apify_webhook_failed",
      });
    } catch (releaseErr) {
      console.error("Apify webhook: failed to release reservation", releaseErr);
    }

    await sql(
      `UPDATE search_runs
       SET status = 'failed', error_message = $1, job_completed_at = now(), job_updated_at = now()
       WHERE id = $2 AND workspace_id = $3`,
      [msg, runId, workspaceId],
    );
  } catch (e) {
    console.error("Apify webhook: failed to update run failure", e);
  }
}

export async function GET() {
  // Health check endpoint (for manual verification)
  return Response.json({ success: true, ok: true });
}

// ✅ Minimal-set webhook: RECEIPT ONLY
// - no dataset fetch
// - no ingest
// - persist job_payload.ingest cursor
export async function POST(request) {
  const headerKey =
    request.headers.get("x-ulka-webhook-secret") ||
    request.headers.get("x-apify-webhook-secret") ||
    "";
  const authHeader = request.headers.get("authorization") || "";
  const bearer = authHeader.match(/^Bearer\s+(.+)$/i);
  const bearerKey = bearer && bearer[1] ? bearer[1] : "";

  const key = headerKey || bearerKey;
  const expected = process.env.APIFY_WEBHOOK_SECRET;

  if (!expected) {
    logError("apify_webhook_secret_missing");
    return Response.json(
      {
        success: false,
        error: {
          code: "APIFY_WEBHOOK_SECRET_MISSING",
          message: "APIFY_WEBHOOK_SECRET が未設定です。",
        },
      },
      { status: 500 },
    );
  }

  if (key !== expected) {
    logWarn("apify_webhook_unauthorized", { hasKey: Boolean(key) });
    return Response.json(
      {
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Webhook key が不正です。",
        },
      },
      { status: 401 },
    );
  }

  let payload = null;
  try {
    payload = await request.json();
  } catch (e) {
    logError("apify_webhook_invalid_json", null, e);
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_JSON",
          message: "JSON の解析に失敗しました。",
        },
      },
      { status: 400 },
    );
  }

  const actorRunId = extractActorRunId(payload);
  const payloadRunId = extractPayloadRunId(payload);
  const eventType = extractEventType(payload);
  const resourceStatus = extractResourceStatus(payload);

  logInfo("apify_webhook_received", {
    eventType: eventType || "(none)",
    resourceStatus: resourceStatus || "(none)",
    actorRunId: actorRunId || "(none)",
    payloadRunId: payloadRunId || "(none)",
    headers: {
      "x-apify-webhook": request.headers.get("x-apify-webhook"),
      "x-apify-webhook-dispatch-id": request.headers.get(
        "x-apify-webhook-dispatch-id",
      ),
      "x-apify-request-origin": request.headers.get("x-apify-request-origin"),
    },
  });

  if (!actorRunId) {
    // 想定外形式でも 2xx を返してリトライ嵐を避ける
    logWarn("apify_webhook_missing_actor_run_id", {
      payload: safeJsonForLog(payload),
    });
    return Response.json({ success: true, ignored: true });
  }

  // Resolve search_run
  let runRow;
  try {
    const rows = payloadRunId
      ? await sql(
          `SELECT id, workspace_id, status, apify_run_id, job_payload
           FROM search_runs
           WHERE id = $1
           LIMIT 1`,
          [payloadRunId],
        )
      : await sql(
          `SELECT id, workspace_id, status, apify_run_id, job_payload
           FROM search_runs
           WHERE apify_run_id = $1
           ORDER BY id DESC
           LIMIT 1`,
          [actorRunId],
        );

    if (!rows.length) {
      logWarn("apify_webhook_run_not_found", { actorRunId, payloadRunId });
      return Response.json({ success: true, ignored: true });
    }

    runRow = rows[0];
  } catch (e) {
    logError("apify_webhook_load_run_failed", { actorRunId, payloadRunId }, e);
    return Response.json({ success: false }, { status: 500 });
  }

  // Ignore stale webhooks
  if (safeString(runRow.apify_run_id || "").trim() !== actorRunId) {
    logWarn("apify_webhook_stale_ignored", {
      runId: Number(runRow.id),
      expectedActorRunId: safeString(runRow.apify_run_id || "").trim(),
      actorRunId,
    });
    return Response.json({ success: true, ignored: true, reason: "stale" });
  }

  const runId = Number(runRow.id);
  const workspaceId = Number(runRow.workspace_id);
  const currentStatus = safeString(runRow.status || "running").toLowerCase();

  if (!Number.isFinite(workspaceId) || workspaceId <= 0) {
    throw new Error(
      `Apify webhook: workspaceId invalid (runId=${runId} actorRunId=${actorRunId} workspaceId=${workspaceId})`,
    );
  }

  // Terminal states -> noop
  if (
    currentStatus === "saved" ||
    currentStatus === "saved_with_warnings" ||
    currentStatus === "failed"
  ) {
    logInfo("apify_webhook_terminal_noop", { runId, status: currentStatus });
    return Response.json({
      success: true,
      runId,
      status: currentStatus,
      noop: true,
    });
  }

  const statusMessage = extractResourceStatusMessage(payload);

  // Failure statuses -> mark failed
  if (
    resourceStatus === "FAILED" ||
    resourceStatus === "ABORTED" ||
    resourceStatus === "TIMED-OUT" ||
    resourceStatus === "TIMED_OUT"
  ) {
    const msg = (statusMessage || `Apify run ${resourceStatus}`).slice(0, 4000);
    await markRunFailed(runId, workspaceId, msg);
    logWarn("apify_webhook_marked_failed", {
      runId,
      workspaceId,
      resourceStatus,
    });
    return Response.json({ success: true, runId, status: "failed" });
  }

  // Not SUCCEEDED yet -> noop
  if (resourceStatus && resourceStatus !== "SUCCEEDED") {
    return Response.json({ success: true, runId, status: currentStatus });
  }

  // SUCCEEDED -> enqueue ingest
  const datasetId = extractDatasetId(payload);
  if (!datasetId) {
    await markRunFailed(
      runId,
      workspaceId,
      "Dataset ID を取得できませんでした",
    );
    return Response.json({ success: true, runId, status: "failed" });
  }

  const jobPayload =
    runRow.job_payload && typeof runRow.job_payload === "object"
      ? runRow.job_payload
      : {};

  const billingScope = safeString(jobPayload?.billingScope || "posts")
    .toLowerCase()
    .trim();

  const pageSize = getPageSizeFromEnv();

  const nextJobPayload = {
    ...jobPayload,
    ingest: {
      datasetId,
      offset: 0,
      pageSize,
      billingScope,
      status: "queued",
      consecutiveEmptyPages: 0,
      total: null,
      processedItems: 0,
      processedPages: 0,
      startedAt: nowIso(),
      updatedAt: nowIso(),
    },
  };

  try {
    await sql(
      `UPDATE search_runs
       SET status = 'queued',
           error_message = NULL,
           job_payload = $1::jsonb,
           job_updated_at = now()
       WHERE id = $2 AND workspace_id = $3`,
      [JSON.stringify(nextJobPayload), runId, workspaceId],
    );
  } catch (e) {
    logError("apify_webhook_enqueue_failed", { runId, workspaceId }, e);
    await markRunFailed(
      runId,
      workspaceId,
      e?.message || "Webhook の ingest enqueue に失敗しました",
    );
    return Response.json({ success: true, runId, status: "failed" });
  }

  logInfo("apify_webhook_enqueued_ingest", {
    runId,
    workspaceId,
    datasetId,
    pageSize,
    billingScope,
  });

  // ✅ Kick process-apify-ingest once (fire-and-forget)
  // - do NOT await
  // - direct internal call (no CRON_SECRET dependency for first kick)
  try {
    void processApifyIngestInternal({ runId }).catch((err) => {
      logError("apify_webhook_kick_failed", { runId, workspaceId }, err);
    });

    logInfo("apify_webhook_kicked_ingest", { runId, workspaceId });
  } catch (e) {
    logError("apify_webhook_kick_unexpected_error", { runId, workspaceId }, e);
  }

  return Response.json({
    success: true,
    runId,
    status: "queued",
    datasetId,
    pageSize,
    billingScope,
  });
}
