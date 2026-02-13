import {
  validateIngestRunInput,
  validateIngestRunChunkInput,
  validateFinalizeInput,
} from "./validation/inputValidation.js";
import { processImages } from "./orchestration/imageProcessing.js";
import {
  ensureSearchRun,
  markRunAsSaving,
} from "./orchestration/runManagement.js";
import { upsertAllData } from "./orchestration/dataUpsert.js";
import { verifyPostsIngested } from "./validation/postVerification.js";
import { executeBilling } from "./billing/billingOrchestrator.js";
import { finalizeRunStatus } from "./orchestration/statusFinalization.js";
import {
  handleIngestError,
  handleChunkError,
} from "./orchestration/errorHandling.js";
import { createWarningManager } from "./logging/warningManager.js";
import { executeFinalizeQuery } from "./finalization/finalizeQuery.js";
import { normalizeBillingScope } from "./billing/platformUtils.js";
import { updateCreatorRelatedAggregatesForCreatorIds } from "./creators/aggregation";
import sql from "@/app/api/utils/sql";

function ensureImagesForResults(results) {
  if (!Array.isArray(results)) {
    return results;
  }

  return results.map((r) => {
    if (!r || typeof r !== "object") {
      return r;
    }

    const copy = { ...r };

    const existingImages = Array.isArray(copy.images)
      ? copy.images.filter((u) => typeof u === "string" && u.trim())
      : null;

    // Ensure `images` exists (for downstream UI / future SNS)
    if (!existingImages || existingImages.length === 0) {
      const candidate =
        copy.thumbnailUrl ||
        copy.displayUrl ||
        copy.videoMetaCoverUrl ||
        copy.videoThumbnailUrl ||
        null;

      copy.images =
        typeof candidate === "string" && candidate.trim()
          ? [candidate.trim()]
          : [];
    } else {
      copy.images = existingImages.map((u) => u.trim());
    }

    // Ensure at least one of thumbnailUrl / displayUrl is present for hosting pipeline
    const first =
      Array.isArray(copy.images) && copy.images.length > 0
        ? copy.images[0]
        : null;
    if (!copy.thumbnailUrl && typeof first === "string" && first.trim()) {
      copy.thumbnailUrl = first.trim();
    }
    if (!copy.displayUrl && typeof first === "string" && first.trim()) {
      copy.displayUrl = first.trim();
    }

    return copy;
  });
}

async function collectRelatedAggregateCreatorIds({ runId, workspaceId }) {
  const rid = Number(runId);
  const wid = Number(workspaceId);
  if (!Number.isFinite(rid) || rid <= 0) return [];
  if (!Number.isFinite(wid) || wid <= 0) return [];

  const rows = await sql(
    `SELECT DISTINCT
        COALESCE(rp.creator_id, c_owner.id) AS creator_id
     FROM run_posts rp
     LEFT JOIN creators c_owner
       ON c_owner.workspace_id = rp.workspace_id
      AND LOWER(COALESCE(c_owner.platform, '')) = LOWER(COALESCE(rp.platform, ''))
      AND LOWER(TRIM(LEADING '@' FROM COALESCE(c_owner.username, ''))) =
          LOWER(TRIM(LEADING '@' FROM COALESCE(rp.owner_username, '')))
     WHERE rp.run_id = $1
       AND rp.workspace_id = $2
       AND rp.deleted_at IS NULL
       AND rp.media_status = 'kept'
       AND rp.platform IS NOT NULL
       AND rp.post_id IS NOT NULL
       AND rp.post_id <> ''
       AND COALESCE(rp.creator_id, c_owner.id) IS NOT NULL`,
    [rid, wid],
  );

  return (rows || [])
    .map((r) => Number(r?.creator_id))
    .filter((id) => Number.isFinite(id) && id > 0);
}

async function countRunKeptPosts({ runId, workspaceId }) {
  const rid = Number(runId);
  const wid = Number(workspaceId);
  if (!Number.isFinite(rid) || rid <= 0) return 0;
  if (!Number.isFinite(wid) || wid <= 0) return 0;

  const rows = await sql(
    `SELECT COUNT(*)::int AS cnt
     FROM run_posts rp
     WHERE rp.run_id = $1
       AND rp.workspace_id = $2
       AND rp.deleted_at IS NULL
       AND rp.media_status = 'kept'
       AND rp.platform IS NOT NULL
       AND rp.post_id IS NOT NULL
       AND rp.post_id <> ''`,
    [rid, wid],
  );
  return Number(rows?.[0]?.cnt || 0);
}

export async function ingestRun({
  runId = null,
  workspaceId,
  platform,
  type,
  query,
  results,
  creators = [],
  createdAt = null,
  billingScope = "posts",
}) {
  let currentPhase = "prepare";
  let resolvedRunId = runId;

  const { wid, normalizedPlatform, normalizedBillingScope } =
    validateIngestRunInput({
      workspaceId,
      platform,
      billingScope,
    });

  const warningManager = createWarningManager();
  let upsertPostsErrorHint = null;

  try {
    // Collect and host images
    currentPhase = "host_images";
    const { resultsWithUrls, creatorsWithUrls } = await processImages(
      results,
      creators,
    );

    // Create or update search run record
    currentPhase = "upsert_search_run";
    resolvedRunId = await ensureSearchRun({
      runId: resolvedRunId,
      workspaceId: wid,
      type,
      query,
      platform: normalizedPlatform,
      resultsWithUrls,
      creatorsWithUrls,
      createdAt,
    });

    // Normalize and upsert data
    currentPhase = "normalize_and_upsert";
    const upsertResult = await upsertAllData({
      resultsWithUrls,
      creatorsWithUrls,
      runId: resolvedRunId,
      workspaceId: wid,
      platformKey: normalizedPlatform,
      warningManager,
      results,
    });
    upsertPostsErrorHint = upsertResult.upsertPostsErrorHint;

    // Verify posts were ingested
    currentPhase = "verify_posts";
    await verifyPostsIngested({
      runId: resolvedRunId,
      workspaceId: wid,
      upsertPostsErrorHint,
      currentPhase,
    });

    // Billing confirmation
    currentPhase = "billing_finalize";
    await executeBilling({
      runId: resolvedRunId,
      workspaceId: wid,
      platformKey: normalizedPlatform,
      normalizedBillingScope,
      results,
      creators,
      hasCriticalWarnings: warningManager.hasCriticalWarnings(),
    });

    // Mark as saved / saved_with_warnings
    currentPhase = "finalize";
    await finalizeRunStatus({
      runId: resolvedRunId,
      workspaceId: wid,
      warnings: warningManager.warnings,
      hasCriticalWarnings: warningManager.hasCriticalWarnings(),
      formatWarningLines: warningManager.formatWarningLines,
    });

    return { runId: resolvedRunId, warnings: warningManager.warnings };
  } catch (error) {
    await handleIngestError({
      error,
      runId: resolvedRunId,
      workspaceId: wid,
      currentPhase,
      formatWarningLines: warningManager.formatWarningLines,
    });
  }
}

export async function ingestRunChunk({
  runId,
  workspaceId,
  platform,
  type,
  query,
  results,
  creators = [],
  createdAt = null,
  billingScope = "posts",
}) {
  let currentPhase = "prepare";

  const { wid, rid, normalizedPlatform, normalizedBillingScope } =
    validateIngestRunChunkInput({
      workspaceId,
      runId,
      platform,
      billingScope,
    });

  const warningManager = createWarningManager();

  try {
    // Ensure results have stable image fields before hosting (non-destructive for already-correct posts)
    const ensuredResults = ensureImagesForResults(results);

    // Collect and host images (chunk-sized)
    currentPhase = "host_images";
    const { resultsWithUrls, creatorsWithUrls } = await processImages(
      ensuredResults,
      creators,
    );

    // Mark run as saving (do NOT write large JSON)
    currentPhase = "mark_saving";
    await markRunAsSaving(rid, wid);

    // Upsert data
    currentPhase = "normalize_and_upsert";
    await upsertAllData({
      resultsWithUrls,
      creatorsWithUrls,
      runId: rid,
      workspaceId: wid,
      platformKey: normalizedPlatform,
      warningManager,
      results: ensuredResults,
      options: {
        includeAggregates: false,
        includeFallbackPosts: false,
      },
    });

    return {
      runId: rid,
      warnings: warningManager.warnings,
      // ✅ return hosted urls so cron runner can save good samples
      resultsWithUrls,
      creatorsWithUrls,
      meta: {
        platform: normalizedPlatform,
        billingScope: normalizedBillingScope,
        chunkResultsCount: Array.isArray(resultsWithUrls)
          ? resultsWithUrls.length
          : 0,
        chunkCreatorsCount: Array.isArray(creatorsWithUrls)
          ? creatorsWithUrls.length
          : 0,
        createdAt,
        type,
        query,
      },
    };
  } catch (error) {
    await handleChunkError({
      error,
      runId: rid,
      workspaceId: wid,
      currentPhase,
      formatWarningLines: warningManager.formatWarningLines,
    });
  }
}

export async function finalizeIngestRun({
  runId,
  workspaceId,
  platform,
  billingScope = "posts",
}) {
  const { wid, rid, platformKey } = validateFinalizeInput({
    workspaceId,
    runId,
    platform,
  });

  const scope = String(billingScope || "posts")
    .toLowerCase()
    .trim();
  const normalizedBillingScope = scope === "creators" ? "creators" : "posts";

  const unit = normalizedBillingScope === "creators" ? "creator" : "post";
  const eventType =
    normalizedBillingScope === "creators"
      ? "search_run_creators_billed"
      : "search_run_posts_billed";

  const finalize = await executeFinalizeQuery({
    runId: rid,
    workspaceId: wid,
    platformKey,
    unit,
    eventType,
    normalizedBillingScope,
  });

  const aggregateWarnings = [];
  let aggregateTargetedCreatorCount = 0;

  // source実行のfinalizeで、run対象creatorだけrelated集計を更新する
  if (normalizedBillingScope === "posts") {
    try {
      const creatorIds = await collectRelatedAggregateCreatorIds({
        runId: rid,
        workspaceId: wid,
      });
      aggregateTargetedCreatorCount = creatorIds.length;

      if (creatorIds.length > 0) {
        await updateCreatorRelatedAggregatesForCreatorIds(wid, creatorIds);

        // 監視: saved後にrelated集計が未更新(null)なら警告を残す
        const missingRows = await sql(
          `SELECT COUNT(*)::int AS missing_count
           FROM creators c
           WHERE c.workspace_id = $1
             AND c.id = ANY($2::int[])
             AND c.related_post_count IS NULL`,
          [wid, creatorIds],
        );
        const missingCount = Number(missingRows?.[0]?.missing_count || 0);
        if (missingCount > 0) {
          aggregateWarnings.push(
            `[phase=related_aggregate_verify] run=${rid} creator_metrics_missing=${missingCount}`,
          );
        }
      } else {
        const runKeptPosts = await countRunKeptPosts({
          runId: rid,
          workspaceId: wid,
        });
        if (runKeptPosts > 0) {
          aggregateWarnings.push(
            `[phase=related_aggregate_targets] run=${rid} kept_posts=${runKeptPosts} but creator_targets=0`,
          );
        }
      }
    } catch (aggErr) {
      console.error(
        "finalizeIngestRun: related aggregate update failed",
        aggErr,
      );
      aggregateWarnings.push(
        `[phase=related_aggregate_failed] ${
          aggErr?.message ? String(aggErr.message) : "unknown error"
        }`,
      );
    }
  }

  return {
    ...finalize,
    aggregateWarnings,
    aggregateTargetedCreatorCount,
    hasAggregateWarnings: aggregateWarnings.length > 0,
  };
}
