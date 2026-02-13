import sql from "@/app/api/utils/sql";
import { normalizeProfiles } from "@/app/api/search-influencers/processors/normalizeProfiles";
import { processOneCreatorWithProfile } from "./creatorProcessor";
import { getProfileMatchKey } from "./profileMatching";
import { hostAndSanitizeInstagramProfile } from "./imageHosting";
import { normalizeUsername } from "./validation";
import { clampString, isRetryableError } from "./utils";
import {
  requeueCreators as requeueCreatorFetchStatus,
  markCreatorFetchStatus,
} from "@/app/api/creators/processors/creatorStatusManager";
import { processTikTokItems } from "@/app/api/creators/processors/tiktokProcessor";
import { processXItems } from "@/app/api/creators/processors/xProcessor";
import { processYouTubeItems } from "@/app/api/creators/processors/youtubeProcessor";

const ACTOR_ID_BY_PLATFORM = {
  instagram: "apify~instagram-profile-scraper",
  tiktok: "clockworks~tiktok-scraper",
  x: "apidojo~tweet-scraper",
  youtube: "streamers~youtube-channel-scraper",
};

function safeInt(v, fallback = 0) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return n;
}

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function normalizePlatform(v) {
  const p = safeString(v).trim().toLowerCase();
  if (p === "instagram" || p === "tiktok" || p === "x" || p === "youtube") {
    return p;
  }
  return "instagram";
}

function normalizeCreators(creators) {
  const out = [];
  for (const c of Array.isArray(creators) ? creators : []) {
    const creatorId = safeInt(c?.id, 0);
    if (!creatorId) continue;
    out.push({
      id: creatorId,
      username: safeString(c?.username).trim(),
      platform: normalizePlatform(c?.platform),
      fetchAttempts: Math.max(1, safeInt(c?.fetch_attempts, 1)),
    });
  }
  return out;
}

function buildErrorMessage(errorLike, fallback = "processing failed") {
  const raw =
    errorLike && typeof errorLike?.message === "string"
      ? errorLike.message
      : safeString(errorLike) || fallback;
  return clampString(raw || fallback, 1200);
}

async function markOriginalCreatorSucceededIfFetching({
  workspaceId,
  creatorId,
}) {
  const wid = Number(workspaceId);
  const cid = Number(creatorId);
  if (!wid || !cid) return;
  await sql(
    `UPDATE creators
     SET fetch_status = 'succeeded',
         fetch_error = NULL,
         fetch_completed_at = now(),
         updated_at = now()
     WHERE workspace_id = $1
       AND id = $2
       AND fetch_status = 'fetching'`,
    [wid, cid]
  );
}

async function handleCreatorFailure({
  workspaceId,
  creatorId,
  attempt,
  maxAttempts,
  error,
  apifyActorId,
  apifyRunId,
  forceRetryable = false,
}) {
  const message = buildErrorMessage(error);
  const retryable = forceRetryable || isRetryableError(error);

  if (retryable && attempt < maxAttempts) {
    await requeueCreators({
      workspaceId,
      creatorIds: [creatorId],
      errorMessage: message,
      attempt,
    });
    return { retryable: true, requeued: true, message };
  }

  await markCreatorFetchStatus({
    workspaceId,
    creatorId,
    status: "failed",
    error: message,
    apifyActorId: apifyActorId || null,
    apifyRunId: apifyRunId || null,
  });

  return { retryable: false, requeued: false, message };
}

async function buildInstagramProfileMap(items) {
  const normalized = normalizeProfiles(items || [], [], "instagram");
  const profileMap = new Map();

  for (const raw of normalized) {
    let hosted = null;
    try {
      hosted = await hostAndSanitizeInstagramProfile(raw);
    } catch {
      hosted = null;
    }
    if (!hosted) continue;
    const key = getProfileMatchKey(hosted);
    if (!key || profileMap.has(key)) continue;
    profileMap.set(key, hosted);
  }

  return profileMap;
}

async function processInstagramCreators({
  workspaceId,
  runId,
  apifyRunId,
  creators,
  items,
  maxAttempts,
}) {
  const results = [];
  const errors = [];

  const profileMap = await buildInstagramProfileMap(items);

  for (const creator of creators) {
    const creatorId = creator.id;
    const requestedUsername = creator.username;
    const requestedKey = normalizeUsername(requestedUsername);

    if (!requestedKey || !profileMap.has(requestedKey)) {
      const failure = await handleCreatorFailure({
        workspaceId,
        creatorId,
        attempt: creator.fetchAttempts,
        maxAttempts,
        error:
          "[dataset_missing_profile] プロフィール情報が見つかりませんでした",
        apifyActorId: ACTOR_ID_BY_PLATFORM.instagram,
        apifyRunId,
        forceRetryable: true,
      });
      errors.push({
        creatorId,
        platform: "instagram",
        ...failure,
      });
      continue;
    }

    try {
      const out = await processOneCreatorWithProfile({
        workspaceId,
        creatorId,
        requestedUsername,
        profile: profileMap.get(requestedKey),
        runId,
      });
      results.push({
        creatorId,
        platform: "instagram",
        ...out,
      });
    } catch (e) {
      const failure = await handleCreatorFailure({
        workspaceId,
        creatorId,
        attempt: creator.fetchAttempts,
        maxAttempts,
        error: e,
        apifyActorId: ACTOR_ID_BY_PLATFORM.instagram,
        apifyRunId,
      });
      errors.push({
        creatorId,
        platform: "instagram",
        ...failure,
      });
    }
  }

  return { results, errors };
}

async function processPlatformCreators({
  workspaceId,
  runId,
  apifyRunId,
  creators,
  platform,
  items,
  maxAttempts,
  runCreatedAt,
}) {
  const results = [];
  const errors = [];

  const processor =
    platform === "tiktok"
      ? processTikTokItems
      : platform === "x"
      ? processXItems
      : platform === "youtube"
      ? processYouTubeItems
      : null;

  if (!processor) {
    for (const creator of creators) {
      const failure = await handleCreatorFailure({
        workspaceId,
        creatorId: creator.id,
        attempt: creator.fetchAttempts,
        maxAttempts,
        error: `unsupported platform: ${platform}`,
        apifyActorId: null,
        apifyRunId,
      });
      errors.push({ creatorId: creator.id, platform, ...failure });
    }
    return { results, errors };
  }

  for (const creator of creators) {
    const creatorId = creator.id;
    try {
      const out = await processor({
        workspaceId,
        runId,
        creatorId,
        username: creator.username,
        apifyRunId,
        items,
        runCreatedAt,
      });

      await markOriginalCreatorSucceededIfFetching({ workspaceId, creatorId });
      results.push({ creatorId, platform, ...out });
    } catch (e) {
      const failure = await handleCreatorFailure({
        workspaceId,
        creatorId,
        attempt: creator.fetchAttempts,
        maxAttempts,
        error: e,
        apifyActorId: ACTOR_ID_BY_PLATFORM[platform] || null,
        apifyRunId,
      });
      errors.push({ creatorId, platform, ...failure });
    }
  }

  return { results, errors };
}

export async function processCreatorsDataset({
  workspaceId,
  runId,
  apifyRunId,
  creators,
  items,
  runCreatedAt,
  maxAttempts = 5,
}) {
  const wid = Number(workspaceId);
  const rid = safeInt(runId, 0);
  const rows = normalizeCreators(creators);
  const dataItems = Array.isArray(items) ? items : [];
  const maxTry = Math.max(1, safeInt(maxAttempts, 5));

  if (!wid || Number.isNaN(wid) || wid <= 0) {
    return { ok: false, error: "workspaceId is required" };
  }

  if (!rows.length) {
    return {
      ok: true,
      processed: 0,
      succeeded: 0,
      failed: 0,
      results: [],
      errors: [],
    };
  }

  if (!rid) {
    await markCreatorsFailed({
      workspaceId: wid,
      creatorIds: rows.map((r) => r.id),
      errorMessage: "runId is required",
    });
    return {
      ok: false,
      error: "runId is required",
      processed: rows.length,
      succeeded: 0,
      failed: rows.length,
      results: [],
      errors: rows.map((r) => ({
        creatorId: r.id,
        platform: r.platform,
        message: "runId is required",
      })),
    };
  }

  const grouped = {
    instagram: [],
    tiktok: [],
    x: [],
    youtube: [],
  };

  for (const row of rows) {
    grouped[row.platform].push(row);
  }

  const allResults = [];
  const allErrors = [];

  if (grouped.instagram.length) {
    const part = await processInstagramCreators({
      workspaceId: wid,
      runId: rid,
      apifyRunId,
      creators: grouped.instagram,
      items: dataItems,
      maxAttempts: maxTry,
    });
    allResults.push(...part.results);
    allErrors.push(...part.errors);
  }

  for (const platform of ["tiktok", "x", "youtube"]) {
    if (!grouped[platform].length) continue;
    const part = await processPlatformCreators({
      workspaceId: wid,
      runId: rid,
      apifyRunId,
      creators: grouped[platform],
      platform,
      items: dataItems,
      maxAttempts: maxTry,
      runCreatedAt,
    });
    allResults.push(...part.results);
    allErrors.push(...part.errors);
  }

  const ok = allErrors.length === 0;
  return {
    ok,
    error: ok ? null : "one_or_more_creators_failed",
    processed: rows.length,
    succeeded: allResults.length,
    failed: allErrors.length,
    results: allResults,
    errors: allErrors,
  };
}

export async function markCreatorsFailed({
  workspaceId,
  creatorIds,
  errorMessage,
}) {
  const wid = Number(workspaceId);
  const ids = (Array.isArray(creatorIds) ? creatorIds : [])
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v > 0);
  if (!wid || Number.isNaN(wid) || wid <= 0 || !ids.length) return;

  await sql(
    `UPDATE creators
     SET fetch_status = 'failed',
         fetch_error = $3,
         fetch_started_at = NULL,
         fetch_next_attempt_at = NULL,
         fetch_completed_at = now(),
         updated_at = now()
     WHERE workspace_id = $1
       AND id = ANY($2::bigint[])`,
    [wid, ids, buildErrorMessage(errorMessage, "processing failed")]
  );
}

export async function requeueCreators({
  workspaceId,
  creatorIds,
  errorMessage,
  attempt,
}) {
  return requeueCreatorFetchStatus({
    workspaceId,
    creatorIds,
    errorMessage: buildErrorMessage(errorMessage, "retry"),
    attempt: Math.max(1, safeInt(attempt, 1)),
  });
}