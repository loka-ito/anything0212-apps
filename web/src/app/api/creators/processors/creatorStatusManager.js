import sql from "@/app/api/utils/sql";
import { clampString, computeNextAttemptDelaySeconds } from "../queue/utils";

export async function setCreatorsApifyRun({
  workspaceId,
  creatorIds,
  apifyActorId,
  apifyRunId,
}) {
  const wid = Number(workspaceId);
  const ids = (creatorIds || []).map((v) => Number(v)).filter((v) => v > 0);
  if (!ids.length) return;

  await sql(
    `UPDATE creators
     SET fetch_apify_actor_id = $3,
         fetch_apify_run_id = $4,
         fetch_error = NULL,
         updated_at = now()
     WHERE workspace_id = $1
       AND id = ANY($2::bigint[])`,
    [wid, ids, apifyActorId || null, apifyRunId || null],
  );
}

export async function requeueCreators({
  workspaceId,
  creatorIds,
  errorMessage,
  attempt,
}) {
  const wid = Number(workspaceId);
  const ids = (creatorIds || []).map((v) => Number(v)).filter((v) => v > 0);
  if (!ids.length) return;

  const delaySec = computeNextAttemptDelaySeconds(attempt || 1);
  await sql(
    `UPDATE creators
     SET fetch_status = 'queued',
         fetch_error = $3,
         fetch_started_at = NULL,
         fetch_next_attempt_at = now() + ($4::text || ' seconds')::interval,
         fetch_apify_actor_id = NULL,
         fetch_apify_run_id = NULL,
         updated_at = now()
     WHERE workspace_id = $1
       AND id = ANY($2::bigint[])`,
    [wid, ids, clampString(errorMessage, 1200), String(delaySec)],
  );
}

export async function markCreatorFetchStatus({
  workspaceId,
  creatorId,
  status,
  error,
  apifyActorId,
  apifyRunId,
}) {
  const wid = Number(workspaceId);
  const cid = Number(creatorId);
  const st = String(status || "").toLowerCase();

  const msg = error ? String(error).slice(0, 1200) : null;

  const nextStatus = st === "succeeded" ? "succeeded" : "failed";

  await sql(
    `UPDATE creators
     SET fetch_status = $3,
         fetch_error = $4,
         fetch_completed_at = now(),
         fetch_apify_actor_id = $5,
         fetch_apify_run_id = $6,
         updated_at = now()
     WHERE workspace_id = $1 AND id = $2`,
    [wid, cid, nextStatus, msg, apifyActorId || null, apifyRunId || null],
  );
}
