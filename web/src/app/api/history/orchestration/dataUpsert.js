import { ensureNormalizedTables } from "../schema";
import { upsertCreators, supplementCreatorIds } from "../creators/upsert";
import {
  insertRunCreators,
  updateCreatorRelatedAggregates,
} from "../creators/aggregation";
import { upsertLatest12Posts } from "../creators/latest12";
import { upsertRunPosts, fallbackUpsertPosts } from "../posts/upsert";
import {
  extractSqlPreviewFromMessage,
  extractParamsCountFromMessage,
} from "../logging/errorFormatters";

export async function upsertAllData({
  resultsWithUrls,
  creatorsWithUrls,
  runId,
  workspaceId,
  platformKey,
  warningManager,
  results,
  options = {},
}) {
  let upsertPostsErrorHint = null;

  const includeAggregates = options?.includeAggregates !== false;
  const includeFallbackPosts = options?.includeFallbackPosts !== false;

  // Ensure normalized tables
  try {
    await ensureNormalizedTables();
  } catch (e) {
    console.error("Failed ensuring normalized tables", e);
    warningManager.pushWarn("ensure_tables_failed", e);
  }

  let creatorIdMap = new Map();

  // Upsert creators
  try {
    creatorIdMap = await upsertCreators(
      creatorsWithUrls,
      workspaceId,
      platformKey,
    );
  } catch (e) {
    console.error("Failed upsertCreators", e);

    let sqlPreview =
      e && typeof e === "object" && e.sqlPreview ? String(e.sqlPreview) : null;

    if (!sqlPreview && e?.message) {
      sqlPreview = extractSqlPreviewFromMessage(e.message);
    }

    let paramsCount =
      e && typeof e === "object" && Number.isFinite(Number(e.paramsCount))
        ? Number(e.paramsCount)
        : null;

    if (paramsCount === null && e?.message) {
      paramsCount = extractParamsCountFromMessage(e.message);
    }

    const stack =
      e && typeof e === "object" && e.stack ? String(e.stack) : null;

    warningManager.pushWarn("creators_upsert_failed", e, {
      platform: platformKey,
      creatorsCount: Array.isArray(creatorsWithUrls)
        ? creatorsWithUrls.length
        : 0,
      sqlPreview: sqlPreview ? sqlPreview.slice(0, 420) : null,
      paramsCount,
      stack: stack ? stack.slice(0, 1200) : null,
    });

    creatorIdMap = new Map();
  }

  // Supplement creator ids
  try {
    creatorIdMap = await supplementCreatorIds(
      resultsWithUrls,
      workspaceId,
      platformKey,
      creatorIdMap,
    );
  } catch (e) {
    console.error("Failed supplementCreatorIds", e);
    warningManager.pushWarn("creators_supplement_failed", e, {
      platform: platformKey,
      resultsCount: Array.isArray(resultsWithUrls) ? resultsWithUrls.length : 0,
    });
  }

  // Upsert posts
  try {
    await upsertRunPosts(
      resultsWithUrls,
      runId,
      workspaceId,
      platformKey,
      creatorIdMap,
    );
  } catch (postsErr) {
    upsertPostsErrorHint = postsErr?.message || String(postsErr);
    console.error("Failed upsertRunPosts", {
      runId,
      platform: platformKey,
      message: upsertPostsErrorHint,
    });
    warningManager.pushWarn("posts_upsert_failed", postsErr, {
      runId,
      platform: platformKey,
      hint: String(upsertPostsErrorHint).slice(0, 500),
    });
  }

  // Insert run_creators aggregation
  try {
    await insertRunCreators(
      creatorsWithUrls,
      runId,
      workspaceId,
      platformKey,
      creatorIdMap,
    );
  } catch (e) {
    console.error("Failed insertRunCreators", e);
    warningManager.pushWarn("run_creators_insert_failed", e, {
      runId,
      platform: platformKey,
    });
  }

  // Upsert latest12 posts (Instagram only)
  try {
    await upsertLatest12Posts(
      creatorsWithUrls,
      workspaceId,
      platformKey,
      creatorIdMap,
    );
  } catch (latestErr) {
    console.error("Failed to upsert latest12_posts", latestErr);
    warningManager.pushWarn("latest12_upsert_failed", latestErr, {
      platform: platformKey,
      creatorsCount: Array.isArray(creatorsWithUrls)
        ? creatorsWithUrls.length
        : 0,
    });
  }

  // Update creator related aggregates (optional for chunk mode)
  if (includeFallbackPosts) {
    try {
      await fallbackUpsertPosts(results, runId, workspaceId);
    } catch (fallbackErr) {
      console.error("Fallback run_posts upsert phase failed", fallbackErr);
      warningManager.pushWarn("fallback_posts_failed", fallbackErr);
    }
  }

  // Update creator related aggregates (optional for chunk mode)
  // NOTE: must run AFTER fallback inserts to reflect final run_posts state.
  if (includeAggregates) {
    try {
      await updateCreatorRelatedAggregates(workspaceId);
    } catch (aggError) {
      console.error("Failed to update creator related aggregates", aggError);
      warningManager.pushWarn("creator_related_agg_failed", aggError);
    }
  }

  return { upsertPostsErrorHint };
}
