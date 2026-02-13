import sql from "@/app/api/utils/sql";
import { validateApifyToken } from "@/app/api/search-influencers/validation";
import {
  getActorRun,
  getDatasetItems,
} from "@/app/api/search-influencers/apify";
import {
  processCreatorsDataset,
  markCreatorsFailed,
} from "@/app/api/creators/queue/apifyDatasetProcessor";
import { finalizeManualRegisterInternal } from "@/app/api/cron/finalize-manual-register/route.js";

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

function extractManualRunId(payload) {
  const n = Number(payload?.manualRunId);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function pushUniqueRunContext(out, seen, runId, workspaceId) {
  const rid = Number(runId);
  const wid = Number(workspaceId);
  if (!Number.isFinite(rid) || rid <= 0) return;
  if (!Number.isFinite(wid) || wid <= 0) return;
  const key = `${wid}:${rid}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({ runId: rid, workspaceId: wid });
}

async function collectRunContextsForActorRun({ actorRunId, manualRunId }) {
  const out = [];
  const seen = new Set();

  try {
    const rows = await sql(
      `SELECT DISTINCT rc.run_id, rc.workspace_id
       FROM run_creators rc
       INNER JOIN creators c
         ON c.workspace_id = rc.workspace_id
        AND c.id = rc.creator_id
       WHERE c.fetch_apify_run_id = $1`,
      [actorRunId]
    );
    for (const row of rows || []) {
      pushUniqueRunContext(out, seen, row?.run_id, row?.workspace_id);
    }
  } catch (e) {
    console.error("Apify creator webhook: failed to collect run contexts", e);
  }

  if (manualRunId) {
    try {
      const rows = await sql(
        `SELECT id AS run_id, workspace_id
         FROM search_runs
         WHERE id = $1
           AND search_type = 'manual_register'
         LIMIT 1`,
        [manualRunId]
      );
      if (rows?.[0]) {
        pushUniqueRunContext(out, seen, rows[0]?.run_id, rows[0]?.workspace_id);
      }
    } catch (e) {
      console.error(
        "Apify creator webhook: failed to resolve manualRunId context",
        e
      );
    }
  }

  return out;
}

async function finalizeRunContexts(runContexts) {
  const out = [];
  for (const ctx of Array.isArray(runContexts) ? runContexts : []) {
    try {
      const res = await finalizeIfReady({
        runId: Number(ctx.runId),
        workspaceId: Number(ctx.workspaceId),
      });
      out.push({
        runId: Number(ctx.runId),
        workspaceId: Number(ctx.workspaceId),
        ...res,
      });
    } catch (e) {
      out.push({
        runId: Number(ctx.runId),
        workspaceId: Number(ctx.workspaceId),
        ok: false,
        error: e?.message || String(e),
      });
    }
  }
  return out;
}

async function finalizeRunIdsForWorkspace({ runIds, workspaceId }) {
  const wid = Number(workspaceId);
  if (!Number.isFinite(wid) || wid <= 0) return [];
  const contexts = [];
  const seen = new Set();
  for (const rid of Array.isArray(runIds) ? runIds : []) {
    pushUniqueRunContext(contexts, seen, rid, wid);
  }
  return finalizeRunContexts(contexts);
}

async function finalizeIfReady({ runId, workspaceId }) {
  const pendingRows = await sql(
    `SELECT COUNT(*)::int AS cnt
     FROM run_creators rc
     INNER JOIN creators c
       ON c.workspace_id = rc.workspace_id
      AND c.id = rc.creator_id
     WHERE rc.run_id = $1
       AND rc.workspace_id = $2
       AND rc.creator_id IS NOT NULL
       AND c.fetch_status IN ('queued','fetching')`,
    [runId, workspaceId]
  );
  const pendingCount = Number(pendingRows?.[0]?.cnt || 0);
  if (pendingCount > 0) return { ok: true, skipped: true, pendingCount };

  const finalizeRes = await finalizeManualRegisterInternal({
    request: new Request("http://internal/api/cron/finalize-manual-register", {
      method: "POST",
    }),
    runId,
  });

  let body = null;
  try {
    body = await finalizeRes.json();
  } catch {
    body = null;
  }

  return {
    ok: finalizeRes?.ok === true,
    status: finalizeRes?.status || null,
    body,
    finalized: finalizeRes?.ok === true,
  };
}

export async function GET() {
  return Response.json({ success: true, ok: true });
}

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
    console.error("Apify creator webhook: APIFY_WEBHOOK_SECRET missing");
    return Response.json(
      {
        success: false,
        error: {
          code: "APIFY_WEBHOOK_SECRET_MISSING",
          message: "APIFY_WEBHOOK_SECRET が未設定です。",
        },
      },
      { status: 500 }
    );
  }

  if (key !== expected) {
    console.error(
      `Apify creator webhook: unauthorized (key mismatch). hasKey=${Boolean(
        key
      )}`
    );
    return Response.json(
      {
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Webhook key が不正です。",
        },
      },
      { status: 401 }
    );
  }

  let payload = null;
  try {
    payload = await request.json();
  } catch (e) {
    console.error("Apify creator webhook: failed to parse json", e);
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_JSON",
          message: "JSON の解析に失敗しました。",
        },
      },
      { status: 400 }
    );
  }

  const actorRunId = extractActorRunId(payload);
  const eventType = extractEventType(payload);
  const resourceStatus = extractResourceStatus(payload);
  const statusMessage = extractResourceStatusMessage(payload);
  const manualRunId = extractManualRunId(payload);

  console.log(
    `[${nowIso()}] [apify-creator-webhook] received eventType=${
      eventType || "(none)"
    } resourceStatus=${resourceStatus || "(none)"} actorRunId=${
      actorRunId || "(none)"
    } manualRunId=${manualRunId || "(none)"} headers=${safeJsonForLog({
      "x-apify-webhook": request.headers.get("x-apify-webhook"),
      "x-apify-webhook-dispatch-id": request.headers.get(
        "x-apify-webhook-dispatch-id"
      ),
      "x-apify-request-origin": request.headers.get("x-apify-request-origin"),
    })}`
  );

  if (!actorRunId) {
    console.error(
      `[${nowIso()}] [apify-creator-webhook] ignored: actorRunId missing payload=${safeJsonForLog(
        payload
      )}`
    );
    return Response.json({ success: true, ignored: true });
  }

  // creators lookup
  const creatorRows = await sql(
    `SELECT id, username, platform, workspace_id, fetch_attempts, fetch_status
     FROM creators
     WHERE fetch_apify_run_id = $1
       AND fetch_status = 'fetching'`,
    [actorRunId]
  );

  if (!creatorRows.length) {
    const runContexts = await collectRunContextsForActorRun({
      actorRunId,
      manualRunId,
    });
    const finalizeResults = await finalizeRunContexts(runContexts);

    return Response.json({
      success: true,
      ignored: true,
      reason: "no_creators",
      finalizeCount: finalizeResults.length,
      finalizeResults,
    });
  }

  const workspaceId = Number(creatorRows[0].workspace_id);
  const creatorIds = creatorRows.map((r) => Number(r.id)).filter((v) => v > 0);

  // capture runIds before any merge/update
  const runRows = await sql(
    `SELECT DISTINCT run_id
     FROM run_creators
     WHERE workspace_id = $1
       AND creator_id = ANY($2::bigint[])`,
    [workspaceId, creatorIds]
  );
  const runIds = Array.from(
    new Set(
      runRows.map((r) => Number(r.run_id)).filter((v) => Number.isFinite(v))
    )
  );
  if (manualRunId && !runIds.includes(manualRunId)) {
    runIds.push(manualRunId);
  }

  // Failure statuses -> mark failed
  if (
    resourceStatus === "FAILED" ||
    resourceStatus === "ABORTED" ||
    resourceStatus === "TIMED-OUT" ||
    resourceStatus === "TIMED_OUT"
  ) {
    const msg = (statusMessage || `Apify run ${resourceStatus}`).slice(0, 4000);
    await markCreatorsFailed({
      workspaceId,
      creatorIds,
      errorMessage: msg,
    });
    for (const rid of runIds) {
      await finalizeIfReady({ runId: rid, workspaceId });
    }
    return Response.json({ success: true, status: "failed" });
  }

  // Not SUCCEEDED yet -> noop
  if (resourceStatus && resourceStatus !== "SUCCEEDED") {
    return Response.json({ success: true, status: "ignored" });
  }

  const tokenValidation = validateApifyToken();
  if (!tokenValidation.valid) {
    await markCreatorsFailed({
      workspaceId,
      creatorIds,
      errorMessage: tokenValidation.error || "Apify token missing",
    });
    const finalizeResults = await finalizeRunIdsForWorkspace({
      runIds,
      workspaceId,
    });
    return Response.json({
      success: true,
      status: "failed",
      finalizeCount: finalizeResults.length,
      finalizeResults,
    });
  }

  const { token: apifyToken } = tokenValidation;

  // dataset items
  let datasetId = extractDatasetId(payload);
  if (!datasetId) {
    try {
      const runInfo = await getActorRun(actorRunId, apifyToken);
      datasetId = runInfo?.defaultDatasetId || null;
    } catch (e) {
      await markCreatorsFailed({
        workspaceId,
        creatorIds,
        errorMessage: e?.message || "Dataset ID を取得できませんでした",
      });
      const finalizeResults = await finalizeRunIdsForWorkspace({
        runIds,
        workspaceId,
      });
      return Response.json({
        success: true,
        status: "failed",
        finalizeCount: finalizeResults.length,
        finalizeResults,
      });
    }
  }

  if (!datasetId) {
    await markCreatorsFailed({
      workspaceId,
      creatorIds,
      errorMessage: "Dataset ID を取得できませんでした",
    });
    const finalizeResults = await finalizeRunIdsForWorkspace({
      runIds,
      workspaceId,
    });
    return Response.json({
      success: true,
      status: "failed",
      finalizeCount: finalizeResults.length,
      finalizeResults,
    });
  }

  let items = [];
  try {
    const data = await getDatasetItems(datasetId, apifyToken);
    items = Array.isArray(data) ? data : [];
  } catch (e) {
    await markCreatorsFailed({
      workspaceId,
      creatorIds,
      errorMessage: e?.message || "結果の取得に失敗しました",
    });
    const finalizeResults = await finalizeRunIdsForWorkspace({
      runIds,
      workspaceId,
    });
    return Response.json({
      success: true,
      status: "failed",
      finalizeCount: finalizeResults.length,
      finalizeResults,
    });
  }

  const maxAttempts = 5;
  const resolvedRunId = manualRunId || (runIds.length === 1 ? runIds[0] : null);
  let runCreatedAt = null;
  if (resolvedRunId) {
    try {
      const rows = await sql(
        `SELECT created_at FROM search_runs WHERE id = $1 AND workspace_id = $2 LIMIT 1`,
        [resolvedRunId, workspaceId]
      );
      runCreatedAt = rows?.[0]?.created_at || null;
    } catch (e) {
      console.error("Apify creator webhook: failed to load runCreatedAt", e);
      runCreatedAt = null;
    }
  }

  try {
    const processResult = await processCreatorsDataset({
      workspaceId,
      runId: resolvedRunId,
      apifyRunId: actorRunId,
      creators: creatorRows,
      items,
      runCreatedAt,
      maxAttempts,
    });

    if (!processResult?.ok) {
      console.error(
        "Apify creator webhook: processCreatorsDataset returned non-ok",
        {
          runId: resolvedRunId,
          workspaceId,
          apifyRunId: actorRunId,
          summary: {
            processed: processResult?.processed ?? null,
            succeeded: processResult?.succeeded ?? null,
            failed: processResult?.failed ?? null,
          },
          error: processResult?.error || null,
        }
      );
    }
  } catch (e) {
    console.error("Apify creator webhook: processing failed", e);
    await markCreatorsFailed({
      workspaceId,
      creatorIds,
      errorMessage: e?.message || "processing failed",
    });
  }

  for (const rid of runIds) {
    await finalizeIfReady({ runId: rid, workspaceId });
  }

  return Response.json({
    success: true,
    status: "ok",
    datasetId,
    processed: creatorIds.length,
  });
}