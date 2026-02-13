import sql from "@/app/api/utils/sql";
import { recoverCreatorsFromApifyRuns } from "@/app/api/creators/queue/apifyFallback";
import { POST as processFetchQueuePOST } from "@/app/api/cron/process-creators-fetch-queue/route.js";
import { processManualRegisterRunInternal } from "@/app/api/cron/process-manual-register-run/route.js";
import { finalizeManualRegisterInternal } from "@/app/api/cron/finalize-manual-register/route.js";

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

function parseParams(input) {
  const limitRaw = input?.limit;
  const fallbackMinutesRaw = input?.fallbackMinutes;
  const maxAttemptsRaw = input?.maxAttempts;

  const limit = Math.max(1, Math.min(safeInt(limitRaw, 5), 50));
  const fallbackMinutes = Math.max(
    5,
    Math.min(safeInt(fallbackMinutesRaw, 20), 240)
  );
  const maxAttempts = Math.max(1, Math.min(safeInt(maxAttemptsRaw, 5), 10));

  return { limit, fallbackMinutes, maxAttempts };
}

async function handleDispatch(request, bodyLike) {
  const expected = normalizeCronSecret(process.env.CRON_SECRET);
  if (!expected) {
    return Response.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  }

  const provided = readCronSecret(request);
  if (!provided || provided !== expected) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { limit, fallbackMinutes, maxAttempts } = parseParams(bodyLike);

  const rows = await sql(
    `SELECT sr.id AS run_id, sr.workspace_id
     FROM search_runs sr
     WHERE sr.search_type = 'manual_register'
       AND sr.status IN ('queued','saving')
       AND (
         COALESCE(sr.job_payload->'manual'->>'phase', '') IN ('accepted','processing_inputs','inputs_processed')
         OR EXISTS (
           SELECT 1
           FROM run_creators rc
           INNER JOIN creators c
             ON c.workspace_id = rc.workspace_id
            AND c.id = rc.creator_id
           WHERE rc.run_id = sr.id
             AND rc.workspace_id = sr.workspace_id
             AND rc.creator_id IS NOT NULL
             AND c.fetch_status IN ('queued','fetching')
         )
       )
     ORDER BY sr.created_at ASC, sr.id ASC
     LIMIT $1`,
    [limit]
  );

  if (!rows.length) {
    return Response.json({ ok: true, processed: 0, results: [] });
  }

  const results = [];
  const secret = normalizeCronSecret(process.env.CRON_SECRET);

  for (const row of rows) {
    const runId = safeInt(row?.run_id, 0);
    const workspaceId = safeInt(row?.workspace_id, 0);
    if (!runId || !workspaceId) continue;

    let inputProcess = null;
    try {
      const inputRes = await processManualRegisterRunInternal({
        request,
        runId,
      });
      let inputJson = null;
      try {
        inputJson = await inputRes.json();
      } catch {
        inputJson = null;
      }
      inputProcess = {
        ok: inputRes.ok,
        status: inputRes.status,
        body: inputJson,
      };
    } catch (e) {
      inputProcess = {
        ok: false,
        status: null,
        body: { ok: false, error: e?.message || String(e) },
      };
    }

    let fallback = null;
    try {
      fallback = await recoverCreatorsFromApifyRuns({
        workspaceId,
        runId,
        fallbackMinutes,
        maxAttempts,
      });
    } catch (e) {
      fallback = { ok: false, error: e?.message || String(e) };
    }

    let processRes = null;
    let processJson = null;
    try {
      const headers = new Headers();
      headers.set("Content-Type", "application/json");
      if (secret) headers.set("x-cron-secret", secret);

      const req = new Request(
        "http://internal/api/cron/process-creators-fetch-queue",
        {
          method: "POST",
          headers,
          body: JSON.stringify({ runId }),
        }
      );

      processRes = await processFetchQueuePOST(req);
      try {
        processJson = await processRes.json();
      } catch {
        processJson = null;
      }
    } catch (e) {
      processJson = { ok: false, error: e?.message || String(e) };
    }

    let finalizeRes = null;
    let finalizeJson = null;
    try {
      finalizeRes = await finalizeManualRegisterInternal({
        request,
        runId,
      });
      try {
        finalizeJson = await finalizeRes.json();
      } catch {
        finalizeJson = null;
      }
    } catch (e) {
      finalizeJson = { ok: false, error: e?.message || String(e) };
    }

    results.push({
      runId,
      workspaceId,
      inputProcess,
      fallback,
      process: {
        ok: processRes ? processRes.ok : false,
        status: processRes ? processRes.status : null,
        body: processJson,
      },
      finalize: {
        ok: finalizeRes ? finalizeRes.ok : false,
        status: finalizeRes ? finalizeRes.status : null,
        body: finalizeJson,
      },
    });
  }

  return Response.json({ ok: true, processed: results.length, results });
}

export async function GET(request) {
  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams.entries());
  return handleDispatch(request, params);
}

export async function POST(request) {
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  return handleDispatch(request, body);
}