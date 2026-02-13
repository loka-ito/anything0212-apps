import sql from "@/app/api/utils/sql";
import {
  getCreditRate,
  rebuildWorkspaceCreditBalances,
} from "@/app/api/utils/creditsPockets";
import { logInfo, logWarn } from "@/app/api/utils/opsLogger";
import { getSubscriptionStatus, getBillingMode } from "./subscriptionUtils";
import { ensureCreditsFresh } from "./balanceValidation";
import {
  getPocketBalances,
  filterPocketsByMode,
  calculateTotalAvailable,
  allocateFromPockets,
} from "./pocketAllocation";

function normalizeBillingScope(value) {
  const scope = String(value || "posts")
    .toLowerCase()
    .trim();
  return scope === "creators" ? "creators" : "posts";
}

function getUnitByScope(normalizedScope) {
  return normalizedScope === "creators" ? "creator" : "post";
}

function getReservationEventType(normalizedScope) {
  return normalizedScope === "creators"
    ? "search_run_creators_reserved"
    : "search_run_posts_reserved";
}

function getReleaseEventType(normalizedScope) {
  return normalizedScope === "creators"
    ? "search_run_creators_reservation_released"
    : "search_run_posts_reservation_released";
}

function parseReservationDeductions(meta) {
  const arr = Array.isArray(meta?.deducted_balances)
    ? meta.deducted_balances
    : [];
  return arr
    .map((d) => {
      const pocket = d?.pocket ? String(d.pocket) : null;
      const periodStart = d?.period_start ? String(d.period_start) : null;
      const periodEnd = d?.period_end ? String(d.period_end) : null;
      const amount = d?.amount != null ? Number(d.amount) : null;
      if (!pocket || !periodStart || !periodEnd) return null;
      if (!Number.isFinite(amount) || amount === 0) return null;
      return {
        pocket,
        period_start: periodStart,
        period_end: periodEnd,
        amount,
      };
    })
    .filter(Boolean);
}

function toPositiveDeductions(deductions) {
  return (Array.isArray(deductions) ? deductions : [])
    .map((d) => {
      const amount = d?.amount != null ? Number(d.amount) : 0;
      if (!Number.isFinite(amount) || amount === 0) return null;
      return {
        pocket: d.pocket,
        period_start: d.period_start,
        period_end: d.period_end,
        amount: Math.abs(amount),
      };
    })
    .filter(Boolean);
}

export async function getRunReservation({
  runId,
  workspaceId,
  billingScope = "posts",
}) {
  const rid = Number(runId);
  const wid = Number(workspaceId);
  const normalizedScope = normalizeBillingScope(billingScope);
  const eventType = getReservationEventType(normalizedScope);

  if (!Number.isFinite(rid) || rid <= 0) return null;
  if (!Number.isFinite(wid) || wid <= 0) return null;

  const rows = await sql(
    `SELECT id, event_type, credits, quantity, rate_id, meta, created_at
     FROM credit_events
     WHERE workspace_id = $1
       AND run_id = $2
       AND event_type = $3
     ORDER BY id DESC
     LIMIT 1`,
    [wid, rid, eventType],
  );

  const row = rows?.[0] || null;
  if (!row) return null;

  const credits = row?.credits != null ? Number(row.credits) : 0;
  const creditsAbs = Math.abs(Number.isFinite(credits) ? credits : 0);
  const deductions = parseReservationDeductions(row?.meta || null);

  return {
    id: Number(row.id),
    eventType: String(row.event_type),
    credits,
    creditsAbs,
    quantity: row?.quantity != null ? Number(row.quantity) : null,
    rateId: row?.rate_id != null ? Number(row.rate_id) : null,
    meta: row?.meta || null,
    deductions,
  };
}

export async function reserveRunCredits({
  runId,
  workspaceId,
  platformKey,
  billingScope = "posts",
  estimatedCount,
}) {
  const rid = Number(runId);
  const wid = Number(workspaceId);
  const count = Number(estimatedCount);
  const normalizedScope = normalizeBillingScope(billingScope);
  const unit = getUnitByScope(normalizedScope);
  const reservationEventType = getReservationEventType(normalizedScope);
  const platform = String(platformKey || "")
    .toLowerCase()
    .trim();

  if (!Number.isFinite(rid) || rid <= 0) {
    throw new Error("reserveRunCredits: invalid runId");
  }
  if (!Number.isFinite(wid) || wid <= 0) {
    throw new Error("reserveRunCredits: invalid workspaceId");
  }
  if (!Number.isFinite(count) || count <= 0) {
    return { skipped: true, reason: "non_positive_estimate" };
  }
  if (!platform) {
    throw new Error("reserveRunCredits: invalid platform");
  }

  const existing = await getRunReservation({
    runId: rid,
    workspaceId: wid,
    billingScope: normalizedScope,
  });
  if (existing) {
    return {
      skipped: true,
      reason: "already_reserved",
      creditsAbs: existing.creditsAbs,
      reservationId: existing.id,
      eventType: existing.eventType,
    };
  }

  const { subscriptionStatus, planCode, currentPeriodEnd } =
    await getSubscriptionStatus(wid);
  const { isInternal, isTrialing, isActive, periodExpired } = getBillingMode(
    subscriptionStatus,
    planCode,
    currentPeriodEnd,
  );

  if (isInternal) {
    return { skipped: true, reason: "internal_plan" };
  }

  if ((!isTrialing && !isActive) || periodExpired) {
    logWarn("run_reservation_blocked_by_plan_state", {
      runId: rid,
      workspaceId: wid,
      periodExpired,
      subscriptionStatus,
    });
    const err = new Error(
      periodExpired
        ? "請求期間が終了しているため開始できません。プラン状態を更新してください。"
        : "有効なプランがないため開始できません。プラン状態を確認してください。",
    );
    err.code = periodExpired ? "SUBSCRIPTION_PERIOD_EXPIRED" : "NO_ACTIVE_PLAN";
    throw err;
  }

  const rate = await getCreditRate({ platform, unit });
  const requiredCredits = Number(count) * Number(rate.creditsPerUnit || 0);
  if (!Number.isFinite(requiredCredits) || requiredCredits <= 0) {
    return { skipped: true, reason: "zero_required_credits" };
  }

  await ensureCreditsFresh({ workspaceId: wid, runId: rid });
  const pocketRows = await getPocketBalances(wid);
  const working = filterPocketsByMode(pocketRows, isTrialing);
  const totalAvailable = calculateTotalAvailable(working);

  if (!Number.isFinite(totalAvailable) || totalAvailable < requiredCredits) {
    logWarn("run_reservation_insufficient_allocatable_credits", {
      runId: rid,
      workspaceId: wid,
      requiredCredits,
      totalAvailable,
      isTrialing,
    });
    const err = new Error(
      `INSUFFICIENT_ALLOCATABLE_CREDITS (required=${requiredCredits}, available=${totalAvailable})`,
    );
    err.code = "INSUFFICIENT_ALLOCATABLE_CREDITS";
    throw err;
  }

  const allowedPockets = isTrialing
    ? new Set(["trial"])
    : new Set(["monthly", "purchased"]);
  const deductions = allocateFromPockets(
    working,
    requiredCredits,
    allowedPockets,
  );

  const meta = {
    runId: rid,
    platform,
    billingScope: normalizedScope,
    unit,
    reservation: true,
    estimatedCount: count,
    creditsPerUnit: Number(rate.creditsPerUnit),
    creditsReservedAbs: requiredCredits,
    deducted_balances: deductions,
  };

  const idempotencyKey = `reserve:${reservationEventType}:${rid}`;
  const inserted = await sql(
    `INSERT INTO credit_events (
       workspace_id,
       event_type,
       quantity,
       rate_id,
       credits,
       meta,
       run_id,
       source,
       reason,
       pocket,
       period_start,
       period_end,
       idempotency_key
     )
     VALUES (
       $1,$2,$3,$4,$5,$6::jsonb,$7,'system','run_credit_reservation',
       NULL,NULL,NULL,$8
     )
     ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
     RETURNING id`,
    [
      wid,
      reservationEventType,
      count,
      Number(rate.rateId),
      -Math.abs(requiredCredits),
      JSON.stringify(meta),
      rid,
      idempotencyKey,
    ],
  );

  let reservationId = inserted?.[0]?.id ? Number(inserted[0].id) : null;
  if (!reservationId) {
    const rows = await sql(
      `SELECT id
       FROM credit_events
       WHERE workspace_id = $1
         AND idempotency_key = $2
       LIMIT 1`,
      [wid, idempotencyKey],
    );
    reservationId = rows?.[0]?.id ? Number(rows[0].id) : null;
  }

  if (reservationId) {
    await rebuildWorkspaceCreditBalances({ workspaceId: wid });
    logInfo("run_reservation_created", {
      runId: rid,
      workspaceId: wid,
      billingScope: normalizedScope,
      reservationId,
      creditsAbs: requiredCredits,
    });
  }

  return {
    reserved: Boolean(reservationId),
    reservationId,
    eventType: reservationEventType,
    creditsAbs: requiredCredits,
  };
}

export async function releaseRunReservation({
  runId,
  workspaceId,
  billingScope = "posts",
  reason = "finalize",
}) {
  const rid = Number(runId);
  const wid = Number(workspaceId);
  const normalizedScope = normalizeBillingScope(billingScope);
  const releaseEventType = getReleaseEventType(normalizedScope);

  if (!Number.isFinite(rid) || rid <= 0)
    return { released: false, reason: "invalid_run" };
  if (!Number.isFinite(wid) || wid <= 0) {
    return { released: false, reason: "invalid_workspace" };
  }

  const reservation = await getRunReservation({
    runId: rid,
    workspaceId: wid,
    billingScope: normalizedScope,
  });
  if (!reservation) {
    logInfo("run_reservation_release_skipped_not_found", {
      runId: rid,
      workspaceId: wid,
      billingScope: normalizedScope,
    });
    return { released: false, reason: "reservation_not_found" };
  }

  const releaseDeductions = toPositiveDeductions(reservation.deductions);
  const idempotencyKey = `release:${releaseEventType}:${rid}`;
  const releaseMeta = {
    runId: rid,
    billingScope: normalizedScope,
    reservationEventType: reservation.eventType,
    reservationEventId: reservation.id,
    releaseReason: reason,
    deducted_balances: releaseDeductions,
  };

  const inserted = await sql(
    `INSERT INTO credit_events (
       workspace_id,
       event_type,
       quantity,
       rate_id,
       credits,
       meta,
       run_id,
       source,
       reason,
       pocket,
       period_start,
       period_end,
       idempotency_key
     )
     VALUES (
       $1,$2,$3,$4,$5,$6::jsonb,$7,'system','run_credit_reservation_release',
       NULL,NULL,NULL,$8
     )
     ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
     RETURNING id`,
    [
      wid,
      releaseEventType,
      reservation.quantity != null ? Number(reservation.quantity) : null,
      reservation.rateId != null ? Number(reservation.rateId) : null,
      Math.abs(Number(reservation.creditsAbs || 0)),
      JSON.stringify(releaseMeta),
      rid,
      idempotencyKey,
    ],
  );

  let releaseId = inserted?.[0]?.id ? Number(inserted[0].id) : null;
  if (!releaseId) {
    const rows = await sql(
      `SELECT id
       FROM credit_events
       WHERE workspace_id = $1
         AND idempotency_key = $2
       LIMIT 1`,
      [wid, idempotencyKey],
    );
    releaseId = rows?.[0]?.id ? Number(rows[0].id) : null;
  }

  if (releaseId) {
    await rebuildWorkspaceCreditBalances({ workspaceId: wid });
    logInfo("run_reservation_released", {
      runId: rid,
      workspaceId: wid,
      billingScope: normalizedScope,
      releaseId,
      creditsAbs: reservation.creditsAbs,
      reason,
    });
  }

  return {
    released: Boolean(releaseId),
    releaseId,
    releaseEventType,
    creditsAbs: reservation.creditsAbs,
  };
}
