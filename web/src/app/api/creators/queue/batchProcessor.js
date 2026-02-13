import sql from "@/app/api/utils/sql";
import { fetchInstagramProfiles } from "@/app/api/search-influencers/platforms/instagram";
import { normalizeProfiles } from "@/app/api/search-influencers/processors/normalizeProfiles";
import { pushDebug } from "./debugCollector";
import { normalizeUsername, isValidInstagramUsername } from "./validation";
import {
  chunkArray,
  clampString,
  isRetryableError,
  computeNextAttemptDelaySeconds,
} from "./utils";
import { getProfileMatchKey } from "./profileMatching";
import { hostAndSanitizeInstagramProfile } from "./imageHosting";
import { processOneCreatorWithProfile } from "./creatorProcessor";

export async function processBatch({
  workspaceId,
  claimed,
  apifyToken,
  maxAttempts,
  concurrency,
  runId,
}) {
  const wid = Number(workspaceId);

  const toProcessAll = claimed.map((r) => ({
    creatorId: Number(r.id),
    username: r.username,
    attempt: Number(r.fetch_attempts || 1),
  }));

  const results = [];
  const errors = [];

  // ✅ validate usernames before hitting Apify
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
      type: "processCreatorsFetchQueueBatch.invalidUsernames",
      count: invalid.length,
      usernames: invalid.map((x) => x.username),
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

  // If everything claimed was invalid, don't call Apify.
  if (!toProcess.length) {
    return { results, errors };
  }

  // ✅ batch fetch profiles (Apify) once for this batch (chunked by 50)
  const requestedKeys = toProcess
    .map((x) => normalizeUsername(x.username))
    .filter(Boolean);
  const uniqueRequestedKeys = Array.from(new Set(requestedKeys));
  const requestedSet = new Set(uniqueRequestedKeys);

  const profileMap = new Map(); // key: requested username (normalized)
  const duplicateKeys = [];

  try {
    const chunks = chunkArray(uniqueRequestedKeys, 50);
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (!chunk.length) continue;

      const items = await fetchInstagramProfiles(chunk, apifyToken);

      // IMPORTANT: avoid fallback usernames here (it can mis-link by index).
      const normalizedProfiles =
        normalizeProfiles(items, [], "instagram") || [];

      for (const rawProfile of normalizedProfiles) {
        let hosted = null;
        try {
          hosted = await hostAndSanitizeInstagramProfile(rawProfile);
        } catch (hostErr) {
          pushDebug({
            type: "hostAndSanitizeInstagramProfile.failed",
            message: hostErr?.message || String(hostErr),
            username: normalizeUsername(
              rawProfile.username ||
                rawProfile.userName ||
                rawProfile.profileName,
            ),
          });
          hosted = null;
        }

        if (!hosted) continue;

        const key = getProfileMatchKey(hosted);
        if (!key) continue;
        if (!requestedSet.has(key)) continue;

        if (profileMap.has(key)) {
          duplicateKeys.push(key);
          pushDebug({
            type: "hostAndSanitizeInstagramProfile.duplicate",
            username: key,
          });
          continue; // don't overwrite
        }

        profileMap.set(key, hosted);
      }
    }
  } catch (batchErr) {
    pushDebug({
      type: "processCreatorsFetchQueueBatch.batchFetchFailed",
      message: batchErr?.message || String(batchErr),
    });

    const message = clampString(
      `[batch_fetch_failed] ${batchErr?.message || String(batchErr) || "Failed"}`,
      1200,
    );

    // re-queue ALL valid claimed and exit this loop
    for (const current of toProcess) {
      await sql(
        `UPDATE creators
           SET fetch_status = 'queued',
               fetch_error = $3,
               fetch_started_at = NULL,
               fetch_next_attempt_at = now() + interval '30 seconds',
               updated_at = now()
           WHERE id = $1 AND workspace_id = $2`,
        [current.creatorId, wid, message],
      );
    }

    errors.push(
      ...toProcess.map((x) => ({
        creatorId: x.creatorId,
        message,
        retryable: true,
      })),
    );

    return { results, errors };
  }

  // ✅ batch match log
  const matched = toProcess.filter((c) => {
    const key = normalizeUsername(c.username);
    return key ? profileMap.has(key) : false;
  }).length;
  const missing = toProcess.length - matched;

  pushDebug({
    type: "processCreatorsFetchQueueBatch.batchMatch",
    requested: toProcess.length,
    matched,
    missing,
    duplicateKeys: duplicateKeys.length,
  });

  const limit = Math.max(1, Math.min(Number(concurrency) || 10, 25));
  let index = 0;

  const workers = Array.from({
    length: Math.min(limit, toProcess.length),
  }).map(async () => {
    while (index < toProcess.length) {
      const current = toProcess[index];
      index += 1;

      try {
        const requestedKey = normalizeUsername(current.username);
        const profile = requestedKey ? profileMap.get(requestedKey) : null;

        if (!profile) {
          if (current.attempt >= maxAttempts) {
            const msg = clampString(
              `[batch_missing] ${maxAttempts}回試行しましたがプロフィールを取得できませんでした`,
              1200,
            );
            await sql(
              `UPDATE creators
                 SET fetch_status = 'failed',
                     fetch_error = $3,
                     fetch_started_at = NULL,
                     fetch_completed_at = now(),
                     updated_at = now()
                 WHERE id = $1 AND workspace_id = $2`,
              [current.creatorId, wid, msg],
            );

            errors.push({
              creatorId: current.creatorId,
              message: msg,
              retryable: false,
            });
            continue;
          }

          const msg =
            "[batch_missing] プロフィール情報が取得できませんでした（リトライします）";

          const delaySec = computeNextAttemptDelaySeconds(current.attempt);
          await sql(
            `UPDATE creators
               SET fetch_status = 'queued',
                   fetch_error = $3,
                   fetch_started_at = NULL,
                   fetch_next_attempt_at = now() + ($4::text || ' seconds')::interval,
                   updated_at = now()
               WHERE id = $1 AND workspace_id = $2`,
            [current.creatorId, wid, msg, String(delaySec)],
          );

          errors.push({
            creatorId: current.creatorId,
            message: msg,
            retryable: true,
          });
          continue;
        }

        const out = await processOneCreatorWithProfile({
          workspaceId: wid,
          creatorId: current.creatorId,
          requestedUsername: current.username,
          profile,
          runId,
        });

        results.push({ ...out, creatorId: current.creatorId });
      } catch (err) {
        const retryable = isRetryableError(err);
        const message = clampString(
          err?.message || String(err) || "Failed",
          1200,
        );

        if (retryable && current.attempt < maxAttempts) {
          const delaySec = computeNextAttemptDelaySeconds(current.attempt);
          await sql(
            `UPDATE creators
               SET fetch_status = 'queued',
                   fetch_error = $3,
                   fetch_started_at = NULL,
                   fetch_next_attempt_at = now() + ($4::text || ' seconds')::interval,
                   updated_at = now()
               WHERE id = $1 AND workspace_id = $2`,
            [current.creatorId, wid, message, String(delaySec)],
          );
        } else {
          await sql(
            `UPDATE creators
               SET fetch_status = 'failed',
                   fetch_error = $3,
                   fetch_started_at = NULL,
                   fetch_completed_at = now(),
                   updated_at = now()
               WHERE id = $1 AND workspace_id = $2`,
            [current.creatorId, wid, message],
          );
        }

        errors.push({ creatorId: current.creatorId, message, retryable });
      } finally {
        // ✅ Stop事故防止: fetching のまま残っていたら queued に戻す
        await sql(
          `UPDATE creators
             SET fetch_status = 'queued',
                 fetch_started_at = NULL,
                 fetch_next_attempt_at = now() + interval '2 minutes',
                 updated_at = now()
             WHERE id = $1
               AND workspace_id = $2
               AND fetch_status = 'fetching'
               AND fetch_completed_at IS NULL`,
          [current.creatorId, wid],
        );
      }
    }
  });

  await Promise.all(workers);

  return { results, errors };
}
