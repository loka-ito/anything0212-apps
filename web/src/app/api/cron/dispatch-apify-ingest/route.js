import sql from "@/app/api/utils/sql";
import { POST as processApifyIngestPOST } from "@/app/api/cron/process-apify-ingest/route.js";
import { POST as processSearchRunStartPOST } from "@/app/api/cron/process-search-run-start/route.js";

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
  const limit = Math.max(1, Math.min(safeInt(limitRaw, 5), 50));
  return { limit };
}

async function callInternalCronHandler({ secret, path, runId, handler }) {
  let processRes = null;
  let processJson = null;

  try {
    const headers = new Headers();
    headers.set("Content-Type", "application/json");
    if (secret) headers.set("x-cron-secret", secret);

    const req = new Request(`http://internal${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ runId }),
    });

    processRes = await handler(req);
    try {
      processJson = await processRes.json();
    } catch {
      processJson = null;
    }
  } catch (e) {
    processJson = { ok: false, error: e?.message || String(e) };
  }

  return {
    ok: processRes ? processRes.ok : false,
    status: processRes ? processRes.status : null,
    body: processJson,
  };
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

  const { limit } = parseParams(bodyLike);

  const startRows = await sql(
    `SELECT id, workspace_id
     FROM search_runs
     WHERE search_type <> 'manual_register'
       AND status = 'queued'
       AND apify_run_id IS NULL
       AND (job_payload IS NULL OR NOT (job_payload ? 'ingest'))
     ORDER BY created_at ASC, id ASC
     LIMIT $1`,
    [limit],
  );

  const ingestRows = await sql(
    `SELECT id, workspace_id
     FROM search_runs
     WHERE search_type <> 'manual_register'
       AND status IN ('queued','saving')
       AND job_payload ? 'ingest'
       AND (job_payload->'ingest'->>'status') IN ('queued','processing','finalizing')
     ORDER BY created_at ASC, id ASC
     LIMIT $1`,
    [limit],
  );

  if (!startRows.length && !ingestRows.length) {
    return Response.json({ ok: true, processed: 0, results: [] });
  }

  const results = [];
  const secret = normalizeCronSecret(process.env.CRON_SECRET);

  for (const row of startRows) {
    const runId = safeInt(row?.id, 0);
    const workspaceId = safeInt(row?.workspace_id, 0);
    if (!runId || !workspaceId) continue;

    const process = await callInternalCronHandler({
      secret,
      path: "/api/cron/process-search-run-start",
      runId,
      handler: processSearchRunStartPOST,
    });

    results.push({
      type: "start",
      runId,
      workspaceId,
      process,
    });
  }

  for (const row of ingestRows) {
    const runId = safeInt(row?.id, 0);
    const workspaceId = safeInt(row?.workspace_id, 0);
    if (!runId || !workspaceId) continue;

    const process = await callInternalCronHandler({
      secret,
      path: "/api/cron/process-apify-ingest",
      runId,
      handler: processApifyIngestPOST,
    });

    results.push({
      type: "ingest",
      runId,
      workspaceId,
      process,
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
