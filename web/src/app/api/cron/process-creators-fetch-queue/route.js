import sql from "@/app/api/utils/sql";
import { processCreatorsFetchQueueBatchForRun } from "@/app/api/creators/_fetchQueue";
import { getRemainingQueuedCountForRun } from "@/app/api/creators/queue/queueManager";
import { POST as finalizeManualRegisterPOST } from "@/app/api/cron/finalize-manual-register/route.js";

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function normalizeCronSecret(v) {
  return String(v || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r?\n/g, "")
    .trim()
    .replace(/^['"]+|['"]+$/g, "");
}

function splitForwardedHeaderValue(v) {
  const s = safeString(v).trim();
  if (!s) return null;
  return s.split(",")[0].trim() || null;
}

function buildOriginFromRequest(request) {
  // Prefer AUTH_URL when host looks internal (Apify can't reach internal hosts)
  const envAuthUrl = process.env.AUTH_URL
    ? String(process.env.AUTH_URL).replace(/\/$/, "")
    : null;

  const proto = splitForwardedHeaderValue(
    request.headers.get("x-forwarded-proto"),
  );
  const xfHost = splitForwardedHeaderValue(
    request.headers.get("x-forwarded-host"),
  );
  const host =
    xfHost || splitForwardedHeaderValue(request.headers.get("host")) || null;

  const candidate = host
    ? `${proto || "https"}://${host}`
    : (() => {
        try {
          return new URL(request.url).origin;
        } catch {
          return null;
        }
      })();

  if (!candidate) return null;

  const hostStr = host ? String(host) : "";
  const isInternalHost =
    hostStr.includes(".e2b-") ||
    hostStr.includes("e2b-foxtrot.dev") ||
    /^\d+-/.test(hostStr) ||
    hostStr.startsWith("localhost") ||
    hostStr.startsWith("127.0.0.1") ||
    hostStr === "internal" ||
    hostStr.endsWith(".internal");

  if (isInternalHost && envAuthUrl) {
    return envAuthUrl;
  }

  return candidate.replace(/\/$/, "");
}

function fireAndForgetKickFinalize({ request, runId }) {
  try {
    const origin = buildOriginFromRequest(request);
    if (!origin) {
      console.warn(
        "process-creators-fetch-queue: could not build origin; skip finalize kick",
        {
          runId,
        },
      );
      return;
    }

    const url = new URL("/api/cron/finalize-manual-register", origin);

    const headers = { "Content-Type": "application/json" };

    const secret = normalizeCronSecret(process.env.CRON_SECRET);
    if (!secret) {
      console.warn(
        "process-creators-fetch-queue: CRON_SECRET missing; skip finalize kick",
        { runId },
      );
      return;
    }
    headers["x-cron-secret"] = secret;

    // fire-and-forget (do not await)
    fetch(url.toString(), {
      method: "POST",
      headers,
      body: JSON.stringify({ runId }),
    }).catch((e) =>
      console.error("process-creators-fetch-queue: finalize kick failed", e),
    );
  } catch (e) {
    console.error(
      "process-creators-fetch-queue: finalize kick setup failed",
      e,
    );
  }
}

function readCronSecret(request) {
  const x = normalizeCronSecret(request.headers.get("x-cron-secret"));
  if (x) return x;

  const h = request.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m && m[1] ? normalizeCronSecret(m[1]) : null;
}

function safeInt(v, fallback = 0) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return n;
}

export async function GET() {
  return Response.json({ ok: true });
}

// POST /api/cron/process-creators-fetch-queue
// Body: { runId }
// - x-cron-secret (preferred) / Authorization: Bearer (back-compat)
// - locks search_runs row (FOR UPDATE) to reduce concurrent kicks
// - runs processCreatorsFetchQueueBatch ONCE (no endpoint-level loops/recursion)
async function handleProcessCreatorsFetchQueue({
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

  // ✅ IMPORTANT:
  // Neon/sql.transaction in this project expects:
  //  - an array of sql queries OR
  //  - a function returning an array
  // (NOT async(txn)=>{...}).
  // We lock the run row only, and do the rest outside the transaction.
  let run = null;
  try {
    const [runRows] = await sql.transaction([
      sql`
        SELECT id, workspace_id, search_type, status
        FROM search_runs
        WHERE id = ${runId}
        FOR UPDATE
      `,
    ]);

    run = runRows?.[0] || null;
  } catch (e) {
    console.error("process-creators-fetch-queue: lock txn failed", e);
    // best-effort: still return 200
    return Response.json({
      ok: false,
      runId,
      kicked: false,
      error: "lock failed",
    });
  }

  if (!run?.id) {
    return Response.json({ error: "run not found" }, { status: 404 });
  }

  const workspaceId = Number(run.workspace_id);
  if (!Number.isFinite(workspaceId) || workspaceId <= 0) {
    return Response.json({ error: "invalid workspace_id" }, { status: 500 });
  }

  const searchType = safeString(run.search_type);
  if (searchType !== "manual_register") {
    return Response.json(
      {
        error: `search_type must be manual_register, got ${safeString(
          searchType,
        )}`,
      },
      { status: 400 },
    );
  }

  // ✅ guard C: idempotent (in-progress + terminal statuses)
  // manual_register は queued / saving のときに kick 可能。
  const st = safeString(run.status).toLowerCase();
  if (st !== "queued" && st !== "saving") {
    return Response.json({
      ok: true,
      runId,
      workspaceId,
      kicked: false,
      reason: `run status is ${st} (idempotent)`,
    });
  }

  // (Optional) COUNT is outside txn (minimal change, avoids txn API mismatch)
  try {
    await sql`
      SELECT COUNT(*)::int AS count
      FROM run_creators
      WHERE run_id = ${runId}
        AND workspace_id = ${workspaceId}
    `;
  } catch (e) {
    console.warn("process-creators-fetch-queue: count failed (non-fatal)", e);
  }

  // ✅ main try/catch: if any error, restore queued
  try {
    // 1) update run status queued -> saving (idempotent)
    if (st === "queued") {
      await sql`
        UPDATE search_runs
        SET status = 'saving',
            job_payload = jsonb_set(
              COALESCE(job_payload, '{}'::jsonb),
              '{ingest,status}',
              '"processing"'::jsonb,
              true
            ),
            job_updated_at = NOW()
        WHERE id = ${runId}
          AND workspace_id = ${workspaceId}
          AND status = 'queued'
      `;
    }

    // 2) process creators fetch queue (one batch)
    const webhookBaseUrl = buildOriginFromRequest(request);
    if (!webhookBaseUrl) {
      throw new Error("webhookBaseUrl is required");
    }
    const result = await processCreatorsFetchQueueBatchForRun({
      workspaceId,
      runId,
      batchSize: 100,
      concurrency: 15,
      webhookBaseUrl,
    });

    // If the worker returned ok=false (but didn't throw), treat it as failure to restore queued.
    if (!result?.ok) {
      throw new Error(
        result?.error ||
          "processCreatorsFetchQueueBatchForRun returned ok=false",
      );
    }

    // 4) If no queued remains in THIS run, finalize ONCE
    try {
      const remainingCount = await getRemainingQueuedCountForRun(
        workspaceId,
        runId,
      );
      if (Number(remainingCount) === 0) {
        // NOTE:
        // manual_register finalize MUST be executed inline (no HTTP self-kick),
        // because serverless environments may drop fire-and-forget fetches.
        // ✅ finalize DIRECTLY (no HTTP fire-and-forget)
        // serverless環境で「未awaitのfetchが途中で落ちる」問題を根絶する
        const headers = new Headers();
        headers.set("Content-Type", "application/json");

        const secret = normalizeCronSecret(process.env.CRON_SECRET);
        if (!secret) {
          console.warn(
            "process-creators-fetch-queue: CRON_SECRET missing; cannot finalize",
            { runId },
          );
        } else {
          headers.set("x-cron-secret", secret);
        }

        const finalizeReq = new Request(
          "http://internal/api/cron/finalize-manual-register",
          {
            method: "POST",
            headers,
            body: JSON.stringify({ runId }),
          },
        );

        const finalizeRes = await finalizeManualRegisterPOST(finalizeReq);
        if (!finalizeRes?.ok) {
          console.error(
            "process-creators-fetch-queue: finalize returned non-ok",
            {
              runId,
              status: finalizeRes?.status,
            },
          );
        }
      }
    } catch (e) {
      console.error(
        "process-creators-fetch-queue: remainingCount check failed",
        e,
      );
    }

    const kicked = result?.kicked === false ? false : true;

    return Response.json({
      ok: true,
      runId,
      workspaceId,
      kicked,
      result,
    });
  } catch (e) {
    console.error("process-creators-fetch-queue: kick failed", e);

    // restore saving -> queued (best effort)
    try {
      await sql`
        UPDATE search_runs
        SET status = 'queued',
            job_payload = jsonb_set(
              COALESCE(job_payload, '{}'::jsonb),
              '{ingest,status}',
              '"queued"'::jsonb,
              true
            ),
            job_updated_at = NOW()
        WHERE id = ${runId}
          AND workspace_id = ${workspaceId}
          AND status = 'saving'
      `;
    } catch (restoreErr) {
      console.error(
        "process-creators-fetch-queue: restore queued failed",
        restoreErr,
      );
    }

    // best-effort: return 200 so the kicker can retry
    return Response.json({
      ok: false,
      runId,
      workspaceId,
      kicked: false,
      error: safeString(e?.message || e),
    });
  }
}

export async function processCreatorsFetchQueueInternal({ request, runId }) {
  return handleProcessCreatorsFetchQueue({
    request,
    skipAuth: true,
    bodyOverride: { runId },
  });
}

export async function POST(request) {
  return handleProcessCreatorsFetchQueue({ request, skipAuth: false });
}
