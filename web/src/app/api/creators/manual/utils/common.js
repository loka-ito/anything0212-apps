import sql from "@/app/api/utils/sql";
import { reserveRunCredits } from "@/app/api/history/billing/runReservation";
import { processCreatorsFetchQueueInternal } from "@/app/api/cron/process-creators-fetch-queue/route.js";

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

export function buildOriginFromRequest(request) {
  const proto = request?.headers?.get?.("x-forwarded-proto");
  const xfHost = request?.headers?.get?.("x-forwarded-host");
  const host = request?.headers?.get?.("host");

  if (proto && xfHost) {
    return `${proto}://${xfHost}`;
  }

  if (host) {
    return `https://${host}`;
  }

  try {
    return new URL(request?.url).origin;
  } catch {
    return null;
  }
}

export function fireAndForgetKickProcessCreatorsFetchQueue({ request, runId }) {
  try {
    // fire-and-forget (do not await)
    void processCreatorsFetchQueueInternal({
      request,
      runId,
    }).catch((e) =>
      console.error(
        "manual_register: kick process-creators-fetch-queue failed",
        e,
      ),
    );
  } catch (e) {
    console.error("manual_register: kick setup failed", e);
  }
}

export function uniquePreserveOrder(arr) {
  const out = [];
  const seen = new Set();
  for (const x of arr || []) {
    const s = String(x || "").trim();
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

// ✅ fetch_queue: creators table is the queue (no extra table)
export async function enqueueCreatorToFetchQueue({
  workspaceId,
  creatorId,
  platform,
}) {
  const wid = Number(workspaceId);
  const cid = Number(creatorId);
  const p = String(platform || "").toLowerCase();

  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("enqueueCreatorToFetchQueue: workspaceId is required");
  }
  if (!cid || Number.isNaN(cid) || cid <= 0) {
    throw new Error("enqueueCreatorToFetchQueue: creatorId is required");
  }
  if (!p) {
    throw new Error("enqueueCreatorToFetchQueue: platform is required");
  }

  await sql(
    `UPDATE creators
     SET fetch_status = 'queued',
         fetch_error = NULL,
         fetch_next_attempt_at = NULL,
         fetch_started_at = NULL,
         fetch_completed_at = NULL,
         updated_at = now()
     WHERE workspace_id = $1
       AND id = $2
       AND platform = $3`,
    [wid, cid, p],
  );
}

// ✅ run_creators: idempotent insert (unique index: (run_id, creator_id) WHERE creator_id IS NOT NULL)
export async function ensureRunCreator({
  runId,
  workspaceId,
  platform,
  username,
  creatorId,
}) {
  const rid = Number(runId);
  const wid = Number(workspaceId);
  const cid = Number(creatorId);
  const p = String(platform || "").toLowerCase();
  const u = String(username || "")
    .trim()
    .replace(/^@/, "");

  if (!rid || Number.isNaN(rid) || rid <= 0) {
    throw new Error("ensureRunCreator: runId is required");
  }
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("ensureRunCreator: workspaceId is required");
  }
  if (!cid || Number.isNaN(cid) || cid <= 0) {
    throw new Error("ensureRunCreator: creatorId is required");
  }
  if (!p || !u) {
    throw new Error("ensureRunCreator: platform/username is required");
  }

  await sql(
    `INSERT INTO run_creators (
       run_id,
       workspace_id,
       creator_id,
       platform,
       username,
       created_at
     ) VALUES ($1,$2,$3,$4,$5,now())
     ON CONFLICT (run_id, creator_id)
     WHERE (creator_id IS NOT NULL)
     DO NOTHING`,
    [rid, wid, cid, p, u],
  );
}

export async function reserveManualRegistrationRun({
  runId,
  workspaceId,
  platform,
  estimatedCount,
}) {
  try {
    await reserveRunCredits({
      runId,
      workspaceId,
      platformKey: platform,
      billingScope: "creators",
      estimatedCount,
    });
  } catch (e) {
    const errCode =
      e && typeof e === "object" && e.code ? String(e.code) : null;
    const message = e?.message || "クレジット予約に失敗しました。";
    const blockReason =
      errCode === "INSUFFICIENT_ALLOCATABLE_CREDITS"
        ? "insufficient_credits"
        : errCode === "NO_ACTIVE_PLAN" ||
            errCode === "SUBSCRIPTION_PERIOD_EXPIRED"
          ? "no_active_plan"
          : "reservation_failed";
    const httpStatus =
      blockReason === "insufficient_credits"
        ? 402
        : blockReason === "no_active_plan"
          ? 403
          : 500;

    const err = new Error(message);
    err.code = errCode || "RESERVATION_FAILED";
    err.blockReason = blockReason;
    err.httpStatus = httpStatus;
    throw err;
  }
}
