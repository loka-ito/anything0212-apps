import { startActorRun } from "@/app/api/search-influencers/apify";
import { chunkArray, clampString } from "../queue/utils";
import { pushDebug } from "../queue/debugCollector";
import {
  normalizeUsername,
  isValidInstagramUsername,
} from "../queue/validation";
import { setCreatorsApifyRun, requeueCreators } from "./creatorStatusManager";
import sql from "@/app/api/utils/sql";

export async function startInstagramBatchRunsAsync({
  workspaceId,
  runId,
  claimed,
  apifyToken,
  maxAttempts,
  webhooks,
}) {
  const wid = Number(workspaceId);
  const rid = Number(runId);
  const list = Array.isArray(claimed) ? claimed : [];

  const results = [];
  const errors = [];

  const toProcessAll = list.map((r) => ({
    creatorId: Number(r.id),
    username: r.username,
    attempt: Number(r.fetch_attempts || 1),
  }));

  const invalid = [];
  const toProcess = [];
  for (const current of toProcessAll) {
    const normalized = normalizeUsername(current.username);
    if (!isValidInstagramUsername(normalized)) {
      invalid.push({ ...current, normalized });
    } else {
      toProcess.push(current);
    }
  }

  if (invalid.length) {
    pushDebug({
      type: "startInstagramBatchRunsAsync.invalidUsernames",
      count: invalid.length,
      usernames: invalid.map((x) => x.username),
      runId: rid,
    });

    for (const bad of invalid) {
      const msg = clampString(
        `[invalid_username] Instagram username が不正です: "${bad.username}"（許可: a-z 0-9 . _）`,
        1200,
      );
      await sql(
        `UPDATE creators
         SET fetch_status = 'failed',
             fetch_error = $3,
             fetch_started_at = NULL,
             fetch_next_attempt_at = NULL,
             fetch_completed_at = now(),
             updated_at = now()
         WHERE id = $1 AND workspace_id = $2`,
        [bad.creatorId, wid, msg],
      );
      errors.push({
        creatorId: bad.creatorId,
        message: msg,
        retryable: false,
      });
    }
  }

  if (!toProcess.length) {
    return {
      processed: list.length,
      started: 0,
      failed: errors.length,
      results,
      errors,
    };
  }

  const chunks = chunkArray(
    toProcess.map((c) => ({
      creatorId: c.creatorId,
      username: normalizeUsername(c.username),
      attempt: c.attempt,
    })),
    50,
  );

  const actorId = "apify~instagram-profile-scraper";

  for (const chunk of chunks) {
    const usernames = chunk.map((c) => c.username).filter(Boolean);
    if (!usernames.length) continue;

    try {
      const apifyRunId = await startActorRun(
        actorId,
        { usernames },
        apifyToken,
        { webhooks },
      );

      await setCreatorsApifyRun({
        workspaceId: wid,
        creatorIds: chunk.map((c) => c.creatorId),
        apifyActorId: actorId,
        apifyRunId,
      });

      results.push({
        platform: "instagram",
        apifyRunId,
        count: chunk.length,
      });
    } catch (e) {
      const msg = clampString(
        `[batch_start_failed] ${
          e?.message || String(e) || "Apify start failed"
        }`,
        1200,
      );
      await requeueCreators({
        workspaceId: wid,
        creatorIds: chunk.map((c) => c.creatorId),
        errorMessage: msg,
        attempt: chunk?.[0]?.attempt || 1,
      });
      errors.push(
        ...chunk.map((c) => ({
          creatorId: c.creatorId,
          message: msg,
          retryable: true,
        })),
      );
    }
  }

  return {
    processed: list.length,
    started: results.reduce((sum, r) => sum + (r.count || 0), 0),
    failed: errors.length,
    results,
    errors,
  };
}
