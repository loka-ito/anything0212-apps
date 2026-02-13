import { validateApifyToken } from "@/app/api/search-influencers/validation";
import {
  enableDebugCollector,
  disableDebugCollector,
  getDebugCollector,
  pushDebug,
} from "./queue/debugCollector";
import { now } from "./queue/utils";
import {
  recoverStaleCreators,
  claimQueuedCreators,
  getRemainingQueuedCount,
  recoverStaleCreatorsForRun,
  claimQueuedCreatorsForRun,
  getRemainingQueuedCountForRun,
} from "./queue/queueManager";
import { processBatch } from "./queue/batchProcessor";
import { buildCreatorWebhookConfig } from "./processors/webhookConfig";
import { startInstagramBatchRunsAsync } from "./processors/instagramProcessor";
import { processManualCreatorsForPlatform } from "./processors/manualPlatformProcessor";

export { isValidInstagramUsername } from "./queue/validation";
export { processTikTokItems } from "./processors/tiktokProcessor";
export { processXItems } from "./processors/xProcessor";
export { processYouTubeItems } from "./processors/youtubeProcessor";

let isRunning = false;
let lastRunAtMs = 0;

const runningRunIds = new Set();

export async function processCreatorsFetchQueueBatch(options = {}) {
  if (isRunning) {
    return { ok: true, skipped: true, reason: "already_running" };
  }

  const {
    workspaceId,
    batchSize = 20,
    concurrency = 10,
    recoveryMinutes = 15,
    maxAttempts = 5,
    minIntervalMs = 1500,
    debug = false,
    debugLimit = 30,
    runId = null,
  } = options || {};

  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    return { ok: false, error: "workspaceId is required" };
  }

  const nowMs = Date.now();
  if (nowMs - lastRunAtMs < minIntervalMs) {
    return { ok: true, skipped: true, reason: "rate_limited" };
  }

  isRunning = true;
  lastRunAtMs = nowMs;

  const startedAt = now();

  if (debug) {
    enableDebugCollector(debugLimit);
  }

  const MAX_LOOPS = 3;
  let loop = 0;

  let totalProcessed = 0;
  let totalSucceeded = 0;
  let totalFailed = 0;

  const allResults = [];
  const allErrors = [];

  try {
    while (loop < MAX_LOOPS) {
      await recoverStaleCreators(wid, recoveryMinutes);

      const tokenValidation = validateApifyToken();
      if (!tokenValidation.valid) {
        return {
          ok: false,
          error: tokenValidation.error || "Apify token missing",
        };
      }

      const apifyToken = tokenValidation.token;

      const claimed = await claimQueuedCreators(wid, batchSize);

      pushDebug({
        type: "processCreatorsFetchQueueBatch.claimed",
        workspaceId: wid,
        count: claimed.length,
        usernames: claimed.map((c) => c.username),
        loop,
      });

      if (!claimed.length) {
        break;
      }

      const { results, errors } = await processBatch({
        workspaceId: wid,
        claimed,
        apifyToken,
        maxAttempts,
        concurrency,
        runId,
      });

      totalProcessed += claimed.length;
      totalSucceeded += results.length;
      totalFailed += errors.length;
      allResults.push(...results);
      allErrors.push(...errors);

      const remainingCount = await getRemainingQueuedCount(wid);

      pushDebug({
        type: "processCreatorsFetchQueueBatch.queuedRemainingCount",
        count: remainingCount,
        loop,
      });

      if (remainingCount <= 0) {
        break;
      }

      loop += 1;
    }

    return {
      ok: true,
      workspaceId: wid,
      processed: totalProcessed,
      succeeded: totalSucceeded,
      failed: totalFailed,
      startedAt,
      finishedAt: now(),
      loops: loop + 1,
      results: allResults,
      errors: allErrors,
      debug: getDebugCollector() || undefined,
    };
  } finally {
    isRunning = false;
    disableDebugCollector();
  }
}

export async function processCreatorsFetchQueueBatchForRun(options = {}) {
  const {
    workspaceId,
    runId,
    batchSize = 20,
    concurrency = 10,
    recoveryMinutes = 15,
    maxAttempts = 5,
    minIntervalMs = 0,
    webhookBaseUrl = null,
  } = options || {};

  const wid = Number(workspaceId);
  const rid = Number(runId);

  if (!wid || Number.isNaN(wid) || wid <= 0) {
    return { ok: false, error: "workspaceId is required" };
  }
  if (!rid || Number.isNaN(rid) || rid <= 0) {
    return { ok: false, error: "runId is required" };
  }
  if (!webhookBaseUrl) {
    return { ok: false, error: "webhookBaseUrl is required" };
  }

  if (runningRunIds.has(rid)) {
    return {
      ok: true,
      runId: rid,
      kicked: false,
      reason: "run already processing (in-memory lock)",
    };
  }

  const nowMs = Date.now();
  if (minIntervalMs > 0 && nowMs - lastRunAtMs < minIntervalMs) {
    return {
      ok: true,
      runId: rid,
      kicked: false,
      reason: "rate_limited",
    };
  }

  runningRunIds.add(rid);
  lastRunAtMs = nowMs;

  const webhookBuild = buildCreatorWebhookConfig({
    baseUrl: webhookBaseUrl,
    runId: rid,
  });
  if (!webhookBuild.ok) {
    return { ok: false, error: webhookBuild.error };
  }
  const webhooks = webhookBuild.webhooks;

  const startedAt = now();

  const MAX_LOOPS = 50;
  let loop = 0;

  let totalProcessed = 0;
  let totalSucceeded = 0;
  let totalFailed = 0;

  const allResults = [];
  const allErrors = [];

  try {
    while (loop < MAX_LOOPS) {
      await recoverStaleCreatorsForRun(wid, rid, recoveryMinutes);

      const tokenValidation = validateApifyToken();
      if (!tokenValidation.valid) {
        return {
          ok: false,
          error: tokenValidation.error || "Apify token missing",
        };
      }

      const apifyToken = tokenValidation.token;

      const claimed = await claimQueuedCreatorsForRun(wid, rid, batchSize);

      pushDebug({
        type: "processCreatorsFetchQueueBatchForRun.claimed",
        workspaceId: wid,
        runId: rid,
        count: claimed.length,
        platforms: Array.from(new Set((claimed || []).map((c) => c.platform))),
        loop,
      });

      if (!claimed.length) {
        break;
      }

      const grouped = new Map();
      for (const c of claimed) {
        const p = String(c.platform || "").toLowerCase();
        if (!grouped.has(p)) grouped.set(p, []);
        grouped.get(p).push(c);
      }

      if (grouped.has("instagram")) {
        const part = grouped.get("instagram");
        const { started, failed, results, errors } =
          await startInstagramBatchRunsAsync({
            workspaceId: wid,
            runId: rid,
            claimed: part,
            apifyToken,
            maxAttempts,
            webhooks,
          });
        totalProcessed += part.length;
        totalSucceeded += started;
        totalFailed += failed;
        allResults.push(...results);
        allErrors.push(...errors);
      }

      for (const [platform, part] of grouped.entries()) {
        if (platform === "instagram") continue;

        const { processed, started, failed, results, errors } =
          await processManualCreatorsForPlatform({
            workspaceId: wid,
            runId: rid,
            platform,
            claimed: part,
            apifyToken,
            concurrency,
            maxAttempts,
            webhooks,
          });

        totalProcessed += processed;
        totalSucceeded += started;
        totalFailed += failed;
        allResults.push(...results);
        allErrors.push(...errors);
      }

      const remainingCount = await getRemainingQueuedCountForRun(wid, rid);
      pushDebug({
        type: "processCreatorsFetchQueueBatchForRun.queuedRemainingCount",
        runId: rid,
        count: remainingCount,
        loop,
      });

      if (remainingCount <= 0) {
        break;
      }

      loop += 1;
    }

    return {
      ok: true,
      kicked: true,
      workspaceId: wid,
      runId: rid,
      processed: totalProcessed,
      succeeded: totalSucceeded,
      failed: totalFailed,
      startedAt,
      finishedAt: now(),
      loops: loop + 1,
      results: allResults,
      errors: allErrors,
    };
  } finally {
    runningRunIds.delete(rid);
  }
}
