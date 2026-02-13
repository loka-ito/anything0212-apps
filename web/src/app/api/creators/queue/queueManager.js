import sql from "@/app/api/utils/sql";
import { pushDebug } from "./debugCollector";

export async function recoverStaleCreators(workspaceId, recoveryMinutes) {
  const wid = Number(workspaceId);

  await sql(
    `UPDATE creators
     SET fetch_status = 'queued',
         fetch_error = COALESCE(fetch_error, '') || CASE WHEN fetch_error IS NULL OR fetch_error = '' THEN '' ELSE '\n' END || '[auto] stale fetching reset',
         fetch_started_at = NULL,
         updated_at = now()
     WHERE workspace_id = $1
       AND platform = 'instagram'
       AND fetch_status = 'fetching'
       AND fetch_apify_run_id IS NULL
       AND fetch_started_at IS NOT NULL
       AND fetch_started_at < (now() - ($2::text || ' minutes')::interval)`,
    [wid, String(recoveryMinutes)],
  );
}

export async function claimQueuedCreators(workspaceId, batchSize) {
  const wid = Number(workspaceId);

  const claimed = await sql(
    `WITH picked AS (
       SELECT id
       FROM creators
       WHERE workspace_id = $1
         AND platform = 'instagram'
         AND fetch_status = 'queued'
         AND (fetch_next_attempt_at IS NULL OR fetch_next_attempt_at <= now())
       ORDER BY updated_at ASC NULLS LAST, id ASC
       FOR UPDATE SKIP LOCKED
       LIMIT $2
     )
     UPDATE creators c
     SET fetch_status = 'fetching',
         fetch_started_at = now(),
         fetch_last_attempt_at = now(),
         fetch_attempts = COALESCE(fetch_attempts, 0) + 1,
         fetch_error = NULL,
         fetch_next_attempt_at = NULL,
         updated_at = now()
     FROM picked
     WHERE c.workspace_id = $1 AND c.id = picked.id
     RETURNING c.id, c.username, c.fetch_attempts`,
    [wid, Math.max(1, Math.min(Number(batchSize) || 20, 200))],
  );

  return claimed;
}

export async function getRemainingQueuedCount(workspaceId) {
  const wid = Number(workspaceId);

  const remainingRows = await sql(
    `SELECT COUNT(*)::int AS cnt
     FROM creators
     WHERE workspace_id = $1
       AND platform = 'instagram'
       AND fetch_status = 'queued'
       AND (fetch_next_attempt_at IS NULL OR fetch_next_attempt_at <= now())`,
    [wid],
  );

  return Number(remainingRows?.[0]?.cnt || 0);
}

// ✅ NEW (manual_register): run単位で stale fetching を queued に戻す
export async function recoverStaleCreatorsForRun(
  workspaceId,
  runId,
  recoveryMinutes,
) {
  const wid = Number(workspaceId);
  const rid = Number(runId);

  await sql(
    `UPDATE creators c
     SET fetch_status = 'queued',
         fetch_error = COALESCE(fetch_error, '') || CASE WHEN fetch_error IS NULL OR fetch_error = '' THEN '' ELSE '\n' END || '[auto] stale fetching reset',
         fetch_started_at = NULL,
         updated_at = now()
     FROM run_creators rc
     WHERE rc.run_id = $1
       AND rc.workspace_id = $2
       AND rc.creator_id IS NOT NULL -- ✅ guard A
       AND rc.creator_id = c.id
       AND c.workspace_id = $2
       AND c.fetch_status = 'fetching'
       AND c.fetch_apify_run_id IS NULL
       AND c.fetch_started_at IS NOT NULL
       AND c.fetch_started_at < (now() - ($3::text || ' minutes')::interval)`,
    [rid, wid, String(recoveryMinutes)],
  );
}

// ✅ NEW (manual_register): run単位で queued creators を claim（SKIP LOCKED）
export async function claimQueuedCreatorsForRun(workspaceId, runId, batchSize) {
  const wid = Number(workspaceId);
  const rid = Number(runId);

  const claimed = await sql(
    `WITH picked AS (
       SELECT c.id
       FROM creators c
       INNER JOIN (
         SELECT rc.creator_id AS creator_id
         FROM run_creators rc
         WHERE rc.run_id = $1
           AND rc.workspace_id = $2
           AND rc.creator_id IS NOT NULL -- ✅ guard A
         GROUP BY rc.creator_id
       ) rcuniq
         ON rcuniq.creator_id = c.id
       WHERE c.workspace_id = $2
         AND c.fetch_status = 'queued'
         AND (c.fetch_next_attempt_at IS NULL OR c.fetch_next_attempt_at <= now())
       ORDER BY c.updated_at ASC NULLS LAST, c.id ASC
       FOR UPDATE OF c SKIP LOCKED
       LIMIT $3
     )
     UPDATE creators c
     SET fetch_status = 'fetching',
         fetch_started_at = now(),
         fetch_last_attempt_at = now(),
         fetch_attempts = COALESCE(fetch_attempts, 0) + 1,
         fetch_error = NULL,
         fetch_next_attempt_at = NULL,
         updated_at = now()
     FROM picked
     WHERE c.workspace_id = $2 AND c.id = picked.id
     RETURNING c.id, c.username, c.platform, c.fetch_attempts`,
    [rid, wid, Math.max(1, Math.min(Number(batchSize) || 20, 200))],
  );

  pushDebug({
    type: "claimQueuedCreatorsForRun",
    workspaceId: wid,
    runId: rid,
    count: (claimed || []).length,
  });

  return claimed;
}

// ✅ NEW (manual_register): run単位で queued 残数を数える
export async function getRemainingQueuedCountForRun(workspaceId, runId) {
  const wid = Number(workspaceId);
  const rid = Number(runId);

  const rows = await sql(
    `SELECT COUNT(*)::int AS cnt
     FROM run_creators rc
     INNER JOIN creators c
       ON c.workspace_id = rc.workspace_id
      AND c.id = rc.creator_id
     WHERE rc.run_id = $1
       AND rc.workspace_id = $2
       AND rc.creator_id IS NOT NULL -- ✅ guard A
       AND c.fetch_status = 'queued'
       AND (c.fetch_next_attempt_at IS NULL OR c.fetch_next_attempt_at <= now())`,
    [rid, wid],
  );

  return Number(rows?.[0]?.cnt || 0);
}
