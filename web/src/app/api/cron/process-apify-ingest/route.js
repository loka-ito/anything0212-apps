import sql from "@/app/api/utils/sql";
import { validateApifyToken } from "@/app/api/search-influencers/validation";
import { processResults } from "@/app/api/search-influencers/processors/processResults";
import { buildTikTokCreators } from "@/app/api/search-influencers/creators/buildTikTokCreators";
import { buildYouTubeCreators } from "@/app/api/search-influencers/creators/buildYouTubeCreators";
import { buildInstagramCreators } from "@/app/api/search-influencers/creators/buildInstagramCreators";
import { buildXCreators } from "@/app/api/search-influencers/creators/buildXCreators";
import { fetchDatasetItemsPageV2 } from "@/app/api/utils/apify/index.js";
import { ingestRunChunk, finalizeIngestRun } from "@/app/api/history/ingest";
import { fetchYouTubeAboutChannelInfoMap } from "@/app/api/search-influencers/platforms/youtubeEnrich";
import { releaseRunReservation } from "@/app/api/history/billing/runReservation";
import { maybeSendRunCompletionNotification } from "@/app/api/utils/runCompletionNotifications";

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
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

// Replace readBearerToken with a dev-friendly cron auth reader
function readCronSecret(request) {
  const x = normalizeCronSecret(request.headers.get("x-cron-secret"));
  if (x) return x;

  const h = request.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m && m[1] ? normalizeCronSecret(m[1]) : null;
}

function normalizeBillingScope(v) {
  const s = safeString(v).toLowerCase().trim();
  if (s === "creators") return "creators";
  return "posts";
}

function normalizePlatform(v) {
  const s = safeString(v).toLowerCase().trim();
  if (s === "instagram" || s === "tiktok" || s === "youtube" || s === "x") {
    return s;
  }
  return null;
}

function safeInt(v, fallback = 0) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return n;
}

function pickSample(arr, max = 20) {
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, max);
}

async function updateJobPayloadAndStatus({
  runId,
  workspaceId,
  nextJobPayload,
  status,
}) {
  await sql(
    `UPDATE search_runs
     SET job_payload = $1::jsonb,
         status = $2,
         job_updated_at = now()
     WHERE id = $3 AND workspace_id = $4`,
    [JSON.stringify(nextJobPayload), status, runId, workspaceId],
  );
}

async function finalizeRunWithWarnings({
  runId,
  workspaceId,
  doneJobPayload,
  warningLines,
}) {
  const lines = Array.isArray(warningLines)
    ? warningLines.map((v) => safeString(v).trim()).filter(Boolean)
    : [];

  if (!lines.length) {
    await updateJobPayloadAndStatus({
      runId,
      workspaceId,
      nextJobPayload: doneJobPayload,
      status: "saved",
    });
    return;
  }

  const warningText = lines.join("\n").slice(0, 4000);
  await sql(
    `UPDATE search_runs
     SET job_payload = $1::jsonb,
         status = 'saved_with_warnings',
         error_message = LEFT(
           CASE
             WHEN COALESCE(error_message, '') = '' THEN $2
             WHEN POSITION($2 IN error_message) > 0 THEN error_message
             ELSE $2 || E'\n' || error_message
           END,
           4000
         ),
         job_completed_at = COALESCE(job_completed_at, now()),
         job_updated_at = now()
     WHERE id = $3 AND workspace_id = $4`,
    [JSON.stringify(doneJobPayload), warningText, runId, workspaceId],
  );
}

async function markRunFailed({ runId, workspaceId, nextJobPayload, error }) {
  const msg =
    error && typeof error?.message === "string"
      ? error.message
      : "finalize failed";

  const safeMsg = String(msg || "finalize failed").slice(0, 4000);

  try {
    try {
      await releaseRunReservation({
        runId,
        workspaceId,
        billingScope: "posts",
        reason: "process_apify_ingest_failed",
      });
    } catch (releaseErr) {
      console.error(
        "process-apify-ingest: failed to release reservation",
        releaseErr,
      );
    }

    await sql(
      `UPDATE search_runs
       SET status = 'failed',
           error_message = $1,
           job_payload = $2::jsonb,
           job_completed_at = COALESCE(job_completed_at, now()),
           job_updated_at = now()
       WHERE id = $3 AND workspace_id = $4`,
      [safeMsg, JSON.stringify(nextJobPayload), runId, workspaceId],
    );

    try {
      await maybeSendRunCompletionNotification({ runId, workspaceId });
    } catch (notifyErr) {
      console.error(
        "process-apify-ingest: failed to send completion notification",
        notifyErr,
      );
    }
  } catch (e) {
    console.error("process-apify-ingest: failed to mark failed", e);
  }
}

async function handleProcessApifyIngest({
  request = null,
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
    `SELECT id, workspace_id, status, job_payload, search_type, search_query, results, creators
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

  const jobPayload =
    run.job_payload && typeof run.job_payload === "object"
      ? run.job_payload
      : {};
  const ingest =
    jobPayload?.ingest && typeof jobPayload.ingest === "object"
      ? jobPayload.ingest
      : null;

  if (!ingest) {
    return Response.json(
      { error: "job_payload.ingest is missing (webhook not received yet?)" },
      { status: 400 },
    );
  }

  const datasetId = safeString(ingest.datasetId).trim();
  if (!datasetId) {
    return Response.json(
      { error: "job_payload.ingest.datasetId is missing" },
      { status: 400 },
    );
  }

  const platform = normalizePlatform(jobPayload?.platform);
  const type = safeString(jobPayload?.type || run.search_type || "");
  const query = safeString(jobPayload?.query || run.search_query || "");
  const billingScope = normalizeBillingScope(
    ingest.billingScope || jobPayload?.billingScope,
  );

  if (!platform) {
    return Response.json(
      { error: "platform missing in job_payload" },
      { status: 400 },
    );
  }

  const offset = Math.max(0, safeInt(ingest.offset, 0));
  const pageSize = Math.max(1, safeInt(ingest.pageSize, 1000));
  const consecutiveEmptyPages = Math.max(
    0,
    safeInt(ingest.consecutiveEmptyPages, 0),
  );

  const existingTotal =
    ingest.total !== undefined && ingest.total !== null
      ? Number.isFinite(Number(ingest.total))
        ? safeInt(ingest.total, 0)
        : null
      : null;

  // Visible status while processing
  if (safeString(run.status).toLowerCase() === "queued") {
    try {
      await sql(
        `UPDATE search_runs
         SET status = 'saving', job_updated_at = now()
         WHERE id = $1 AND workspace_id = $2`,
        [runId, workspaceId],
      );
    } catch (e) {
      console.error("process-apify-ingest: failed to mark saving", e);
    }
  }

  const tokenValidation = validateApifyToken();
  if (!tokenValidation.valid) {
    return Response.json({ error: tokenValidation.error }, { status: 400 });
  }

  // 1 page fetch
  const page = await fetchDatasetItemsPageV2(datasetId, {
    offset,
    limit: pageSize,
    token: tokenValidation.token,
    includeTotal: existingTotal == null,
  });

  const items = Array.isArray(page.items) ? page.items : [];
  const total = existingTotal != null ? existingTotal : page.total;

  // done check
  let nextConsecutiveEmptyPages = consecutiveEmptyPages;
  if (items.length === 0) {
    nextConsecutiveEmptyPages += 1;
  } else {
    nextConsecutiveEmptyPages = 0;
  }

  const nextOffset = items.length > 0 ? offset + items.length : offset;

  const doneByTotal = total != null ? nextOffset >= total : false;
  const doneByEmpty = total == null ? nextConsecutiveEmptyPages >= 2 : false;
  const done = doneByTotal || doneByEmpty;

  // ingest only when items exist
  let processedResults = [];
  let creators = [];

  if (items.length > 0) {
    processedResults = processResults(items, type, platform, {
      inputValue: query,
    });

    if (platform === "tiktok") {
      creators = buildTikTokCreators(items);
    } else if (platform === "youtube") {
      let aboutMap = new Map();
      try {
        const channelIds = (items || [])
          .map((it) => {
            const raw = it?.channelId || it?.channelID || it?.ChannelId || "";
            const s =
              typeof raw === "string" ? raw.trim() : String(raw || "").trim();
            return s;
          })
          .filter(Boolean);

        if (channelIds.length > 0) {
          aboutMap = await fetchYouTubeAboutChannelInfoMap(
            channelIds,
            tokenValidation.token,
            { chunkSize: 30 },
          );
        }
      } catch (e) {
        console.error("[process-apify-ingest] YouTube Stage2 failed", e);
        aboutMap = new Map();
      }

      creators = buildYouTubeCreators(items, { aboutMap });
    } else if (platform === "x") {
      creators = buildXCreators(items, { inputValue: query });
    } else {
      const forceFetchAll =
        platform === "instagram" && (type === "account" || type === "hashtag");
      creators = await buildInstagramCreators(
        processedResults,
        platform,
        tokenValidation.token,
        workspaceId,
        { forceFetchAll, chunkSize: 50 },
      );
    }

    const chunkRes = await ingestRunChunk({
      runId,
      workspaceId,
      platform,
      type,
      query,
      results: processedResults,
      creators,
      createdAt: jobPayload?.createdAt || null,
      billingScope,
    });

    const resultsWithUrls = chunkRes?.resultsWithUrls;
    const creatorsWithUrls = chunkRes?.creatorsWithUrls;

    // One-time samples (avoid huge json in search_runs.results/creators)
    const currentResultsArr = Array.isArray(run.results) ? run.results : [];
    const currentCreatorsArr = Array.isArray(run.creators) ? run.creators : [];

    const shouldUpdateSamples =
      (currentResultsArr.length === 0 && processedResults.length > 0) ||
      (currentCreatorsArr.length === 0 && creators.length > 0);

    if (shouldUpdateSamples) {
      // ✅ Prefer hosted URLs, but never crash if they are missing
      const sampleResults = currentResultsArr.length
        ? currentResultsArr
        : pickSample(resultsWithUrls ?? processedResults, 20);
      const sampleCreators = currentCreatorsArr.length
        ? currentCreatorsArr
        : pickSample(creatorsWithUrls ?? creators, 20);

      try {
        await sql(
          `UPDATE search_runs
           SET results = $1::jsonb,
               creators = $2::jsonb,
               job_updated_at = now()
           WHERE id = $3 AND workspace_id = $4`,
          [
            JSON.stringify(sampleResults),
            JSON.stringify(sampleCreators),
            runId,
            workspaceId,
          ],
        );
      } catch (e) {
        console.error("process-apify-ingest: failed to write samples", e);
      }
    }
  }

  // Persist cursor
  const nextJobPayload = {
    ...jobPayload,
    ingest: {
      ...ingest,
      datasetId,
      offset: nextOffset,
      pageSize,
      billingScope,
      consecutiveEmptyPages: nextConsecutiveEmptyPages,
      total: total != null ? total : null,
      processedItems: safeInt(ingest.processedItems, 0) + items.length,
      processedPages:
        safeInt(ingest.processedPages, 0) + (items.length > 0 ? 1 : 0),
      status: done ? "finalizing" : "processing",
      updatedAt: nowIso(),
    },
  };

  await updateJobPayloadAndStatus({
    runId,
    workspaceId,
    nextJobPayload,
    status: "saving",
  });

  let finalize = null;
  if (done) {
    try {
      finalize = await finalizeIngestRun({
        runId,
        workspaceId,
        platform,
        billingScope,
      });

      const doneJobPayload = {
        ...nextJobPayload,
        ingest: {
          ...nextJobPayload.ingest,
          status: "done",
          finalizedAt: nowIso(),
          updatedAt: nowIso(),
        },
      };

      await finalizeRunWithWarnings({
        runId,
        workspaceId,
        doneJobPayload,
        warningLines: finalize?.aggregateWarnings || [],
      });

      try {
        await maybeSendRunCompletionNotification({ runId, workspaceId });
      } catch (notifyErr) {
        console.error(
          "process-apify-ingest: failed to send completion notification",
          notifyErr,
        );
      }
    } catch (e) {
      console.error("process-apify-ingest: finalize failed", e);

      const failedJobPayload = {
        ...nextJobPayload,
        ingest: {
          ...nextJobPayload.ingest,
          status: "failed",
          lastError: {
            message:
              e && typeof e?.message === "string"
                ? e.message
                : "finalize failed",
            name: e && typeof e?.name === "string" ? e.name : null,
            code: e && typeof e?.code === "string" ? e.code : null,
            at: nowIso(),
          },
          updatedAt: nowIso(),
        },
      };

      await markRunFailed({
        runId,
        workspaceId,
        nextJobPayload: failedJobPayload,
        error: e,
      });

      return Response.json(
        {
          ok: false,
          error: "finalize failed",
          message:
            e && typeof e?.message === "string" ? e.message : "finalize failed",
          runId,
          workspaceId,
        },
        { status: 500 },
      );
    }
  }

  return Response.json({
    ok: true,
    runId,
    workspaceId,
    platform,
    billingScope,
    page: {
      offset,
      pageSize,
      itemsFetched: items.length,
      processedResults: Array.isArray(processedResults)
        ? processedResults.length
        : 0,
      creatorsBuilt: Array.isArray(creators) ? creators.length : 0,
    },
    progress: {
      nextOffset,
      total: total != null ? total : null,
      consecutiveEmptyPages: nextConsecutiveEmptyPages,
      done,
      reason: doneByTotal
        ? "offset>=total"
        : doneByEmpty
          ? "empty_pages>=2"
          : null,
    },
    finalize,
  });
}

export async function processApifyIngestInternal({ runId }) {
  return handleProcessApifyIngest({
    skipAuth: true,
    bodyOverride: { runId },
  });
}

export async function POST(request) {
  return handleProcessApifyIngest({ request, skipAuth: false });
}
