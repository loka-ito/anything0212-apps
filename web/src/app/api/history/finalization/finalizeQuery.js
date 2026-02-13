import sql from "@/app/api/utils/sql";
import { rebuildWorkspaceCreditBalances } from "@/app/api/utils/creditsPockets";
import { logError, logInfo, logWarn } from "@/app/api/utils/opsLogger";
import { PRICING_VERSION } from "../billing/constants";
import {
  getSubscriptionStatus,
  getBillingMode,
} from "../billing/subscriptionUtils";
import { ensureCreditsFresh } from "../billing/balanceValidation";
import {
  getPocketBalances,
  filterPocketsByMode,
  calculateTotalAvailable,
  allocateFromPockets,
} from "../billing/pocketAllocation";
import {
  getRunReservation,
  releaseRunReservation,
} from "../billing/runReservation";

export async function executeFinalizeQuery({
  runId,
  workspaceId,
  platformKey,
  unit,
  eventType,
  normalizedBillingScope,
}) {
  const billableSql =
    normalizedBillingScope === "creators"
      ? `SELECT COUNT(*)::numeric(18,6) AS quantity
         FROM run_creators
         WHERE run_id = $1 AND workspace_id = $2`
      : `SELECT COUNT(*)::numeric(18,6) AS quantity
         FROM content_sources cs
         JOIN run_posts rp ON rp.id = cs.content_id
         WHERE cs.source_id = $1
           AND cs.workspace_id = $2
           AND rp.deleted_at IS NULL
           AND rp.workspace_id = $2`;

  const qtyRows = await sql(billableSql, [runId, workspaceId]);
  const quantity =
    qtyRows?.[0]?.quantity != null ? Number(qtyRows[0].quantity) : 0;

  // Always resolve a rate row (even if quantity=0, for consistent saved data)
  const rateRows = await sql(
    `SELECT id::bigint AS rate_id, credits_per_unit::numeric(18,6) AS credits_per_unit
     FROM credit_rates
     WHERE platform = $1::text
       AND unit = $2::text
       AND effective_from <= now()
       AND (effective_to IS NULL OR effective_to > now())
     ORDER BY effective_from DESC
     LIMIT 1`,
    [platformKey, unit],
  );

  const rateId =
    rateRows?.[0]?.rate_id != null ? Number(rateRows[0].rate_id) : null;
  const creditsPerUnit =
    rateRows?.[0]?.credits_per_unit != null
      ? Number(rateRows[0].credits_per_unit)
      : null;

  if (!rateId || !Number.isFinite(rateId) || !Number.isFinite(creditsPerUnit)) {
    logError("billing_finalize_missing_rate", {
      runId: Number(runId),
      workspaceId: Number(workspaceId),
      platform: platformKey,
      unit,
    });
    throw new Error(
      `finalizeIngestRun: missing credit_rate for ${platformKey}/${unit}`,
    );
  }

  const creditsAbs = Number(quantity) * Number(creditsPerUnit);
  const credits = -creditsAbs;
  logInfo("billing_finalize_started", {
    runId: Number(runId),
    workspaceId: Number(workspaceId),
    platform: platformKey,
    unit,
    billingScope: normalizedBillingScope,
    quantity,
    creditsPerUnit,
    creditsAbs,
  });

  // Decide billing mode
  const { subscriptionStatus, planCode, currentPeriodEnd } =
    await getSubscriptionStatus(workspaceId);
  const { isInternal, isTrialing, isActive, periodExpired } = getBillingMode(
    subscriptionStatus,
    planCode,
    currentPeriodEnd,
  );
  const reservation = await getRunReservation({
    runId,
    workspaceId,
    billingScope: normalizedBillingScope,
  });
  const hasReservation = Boolean(
    reservation && Number(reservation.creditsAbs || 0) > 0,
  );

  if (
    !isInternal &&
    !hasReservation &&
    ((!isTrialing && !isActive) || periodExpired)
  ) {
    logWarn("billing_finalize_blocked_by_plan_state", {
      runId: Number(runId),
      workspaceId: Number(workspaceId),
      periodExpired,
      hasReservation,
      subscriptionStatus,
    });
    const err = new Error(
      periodExpired
        ? "請求期間が終了しているため課金確定できません。プラン状態を更新してください。"
        : "有効なプランがありません。オーナーにお問い合わせください。",
    );
    err.code = periodExpired ? "SUBSCRIPTION_PERIOD_EXPIRED" : "NO_ACTIVE_PLAN";
    throw err;
  }

  // 実行開始時に予約済みなら、最終課金前に予約を戻して通常課金へ置換する
  if (!isInternal && hasReservation) {
    await releaseRunReservation({
      runId,
      workspaceId,
      billingScope: normalizedBillingScope,
      reason: "finalize",
    });
  }

  // If nothing billable, do not insert any billed credit_event.
  if (
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    !Number.isFinite(creditsAbs) ||
    creditsAbs <= 0
  ) {
    const upd = await sql(
      `UPDATE search_runs sr
       SET
         posts_billable_count = CASE WHEN $3::text = 'posts' THEN $4::int ELSE 0 END,
         creators_billable_count = CASE WHEN $3::text = 'creators' THEN $4::int ELSE 0 END,
         credits_consumed = 0,
         pricing_version = $5::text,
         billed_at = COALESCE(sr.billed_at, now()),
         status = 'saved',
         job_completed_at = now(),
         job_updated_at = now()
       WHERE sr.id = $1 AND sr.workspace_id = $2
       RETURNING sr.id`,
      [runId, workspaceId, normalizedBillingScope, 0, PRICING_VERSION],
    );

    const okId = upd?.[0]?.id != null ? Number(upd[0].id) : null;
    if (!okId) {
      throw new Error("finalizeIngestRun: failed to update search_runs");
    }

    logInfo("billing_finalize_saved_zero_billable", {
      runId: okId,
      workspaceId: Number(workspaceId),
      billingScope: normalizedBillingScope,
      quantity: 0,
      creditsConsumedAbs: 0,
    });

    return {
      runId: okId,
      eventType,
      billingScope: normalizedBillingScope,
      quantity: 0,
      rateId,
      credits: 0,
      creditsConsumedAbs: 0,
      hasCreditEvent: false,
      insertedCreditEvent: false,
      pricingVersion: PRICING_VERSION,
    };
  }

  // Pocket billing mode (trial/active)
  if (!isInternal) {
    await ensureCreditsFresh({ workspaceId, runId });

    const pocketRows = await getPocketBalances(workspaceId);
    const working = filterPocketsByMode(pocketRows, isTrialing);
    const totalAvailable = calculateTotalAvailable(working);

    const allowedPockets = isTrialing
      ? new Set(["trial"])
      : new Set(["monthly", "purchased"]);

    if (
      !Number.isFinite(totalAvailable) ||
      totalAvailable < Number(creditsAbs || 0)
    ) {
      logWarn("billing_finalize_insufficient_allocatable_credits", {
        runId: Number(runId),
        workspaceId: Number(workspaceId),
        requiredCredits: Number(creditsAbs || 0),
        totalAvailable,
        isTrialing,
      });
      const err = new Error(
        `INSUFFICIENT_ALLOCATABLE_CREDITS (required=${creditsAbs}, available=${totalAvailable}, mode=${
          isTrialing ? "trialing" : "active"
        })`,
      );
      err.code = "INSUFFICIENT_ALLOCATABLE_CREDITS";
      throw err;
    }

    const deductions = allocateFromPockets(working, creditsAbs, allowedPockets);
    const dominant = deductions?.[0] || null;

    if (!dominant?.pocket || !dominant?.period_start || !dominant?.period_end) {
      logError("billing_finalize_deduction_missing", {
        runId: Number(runId),
        workspaceId: Number(workspaceId),
        creditsAbs,
      });
      const err = new Error(
        `BILLING_DEDUCTION_MISSING finalize (runId=${runId}, workspaceId=${workspaceId}, creditsAbs=${creditsAbs})`,
      );
      err.code = "BILLING_DEDUCTION_MISSING";
      throw err;
    }

    const meta = {
      runId,
      platform: platformKey,
      pricingVersion: PRICING_VERSION,
      billingScope: normalizedBillingScope,
      unit,
      creditsConsumedAbs: creditsAbs,
      deducted_balances: deductions,
    };

    const insRows = await sql(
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
         period_end
       ) VALUES (
         $1,$2,$3,$4,$5,$6::jsonb,$7,'system',NULL,$8,$9,$10
       )
       ON CONFLICT (workspace_id, event_type, run_id)
       WHERE (run_id IS NOT NULL)
       DO NOTHING
       RETURNING id`,
      [
        workspaceId,
        eventType,
        quantity,
        rateId,
        credits,
        JSON.stringify(meta),
        runId,
        String(dominant.pocket),
        new Date(dominant.period_start),
        new Date(dominant.period_end),
      ],
    );

    const inserted = (insRows || []).length > 0;

    const upd = await sql(
      `UPDATE search_runs sr
       SET
         posts_billable_count = CASE WHEN $3::text = 'posts' THEN $4::int ELSE 0 END,
         creators_billable_count = CASE WHEN $3::text = 'creators' THEN $4::int ELSE 0 END,
         credits_consumed = $5::numeric(18,6),
         pricing_version = $6::text,
         billed_at = COALESCE(sr.billed_at, now()),
         status = 'saved',
         job_completed_at = now(),
         job_updated_at = now()
       WHERE sr.id = $1 AND sr.workspace_id = $2
       RETURNING sr.id`,
      [
        runId,
        workspaceId,
        normalizedBillingScope,
        quantity,
        creditsAbs,
        PRICING_VERSION,
      ],
    );

    const okId = upd?.[0]?.id != null ? Number(upd[0].id) : null;
    if (!okId) {
      throw new Error("finalizeIngestRun: failed to update search_runs");
    }

    try {
      await rebuildWorkspaceCreditBalances({ workspaceId });
    } catch (e) {
      logError(
        "billing_finalize_rebuild_balance_failed",
        { runId: Number(runId), workspaceId: Number(workspaceId) },
        e,
      );
    }

    logInfo("billing_finalize_saved", {
      runId: okId,
      workspaceId: Number(workspaceId),
      billingScope: normalizedBillingScope,
      quantity,
      creditsConsumedAbs: creditsAbs,
      insertedCreditEvent: inserted,
    });

    return {
      runId: okId,
      eventType,
      billingScope: normalizedBillingScope,
      quantity,
      rateId,
      credits,
      creditsConsumedAbs: creditsAbs,
      hasCreditEvent: true,
      insertedCreditEvent: inserted,
      pricingVersion: PRICING_VERSION,
    };
  }

  // Internal billing mode: keep legacy behavior (no pocket columns)
  const finalizeSql = `
    WITH billable AS (
      ${billableSql}
    ),
    rate AS (
      SELECT id::bigint AS rate_id, credits_per_unit::numeric(18,6) AS credits_per_unit
      FROM credit_rates
      WHERE platform = $3::text
        AND unit = $4::text
        AND effective_from <= now()
        AND (effective_to IS NULL OR effective_to > now())
      ORDER BY effective_from DESC
      LIMIT 1
    ),
    calc AS (
      SELECT
        billable.quantity AS quantity,
        rate.rate_id AS rate_id,
        (billable.quantity * rate.credits_per_unit)::numeric(18,6) AS credits_abs,
        (-(billable.quantity * rate.credits_per_unit))::numeric(18,6) AS credits
      FROM billable
      CROSS JOIN rate
    ),
    ins AS (
      INSERT INTO credit_events (
        workspace_id,
        event_type,
        quantity,
        rate_id,
        credits,
        meta,
        run_id,
        source,
        reason
      )
      SELECT
        $2,
        $5::text,
        c.quantity,
        c.rate_id,
        c.credits,
        jsonb_build_object(
          'runId', $1,
          'platform', $3::text,
          'pricingVersion', $6::text,
          'billingScope', $7::text,
          'unit', $4::text,
          'creditsConsumedAbs', c.credits_abs
        ),
        $1,
        'system',
        NULL
      FROM calc c
      WHERE c.quantity > 0
      ON CONFLICT (workspace_id, event_type, run_id)
      WHERE (run_id IS NOT NULL)
      DO NOTHING
      RETURNING quantity, rate_id, credits
    ),
    existing AS (
      SELECT ce.quantity, ce.rate_id, ce.credits
      FROM credit_events ce
      WHERE ce.workspace_id = $2
        AND ce.run_id = $1
        AND ce.event_type = $5::text
      ORDER BY ce.id DESC
      LIMIT 1
    ),
    chosen AS (
      SELECT quantity, rate_id, credits, TRUE AS has_event, TRUE AS inserted
      FROM ins
      UNION ALL
      SELECT quantity, rate_id, credits, TRUE AS has_event, FALSE AS inserted
      FROM existing
      UNION ALL
      SELECT c.quantity, c.rate_id, c.credits, FALSE AS has_event, FALSE AS inserted
      FROM calc c
      LIMIT 1
    ),
    upd AS (
      UPDATE search_runs sr
      SET
        posts_billable_count = CASE WHEN $7::text = 'posts' THEN (chosen.quantity)::int ELSE 0 END,
        creators_billable_count = CASE WHEN $7::text = 'creators' THEN (chosen.quantity)::int ELSE 0 END,
        credits_consumed = ABS(chosen.credits)::numeric(18,6),
        pricing_version = $6::text,
        billed_at = COALESCE(sr.billed_at, now()),
        status = 'saved',
        job_completed_at = now(),
        job_updated_at = now()
      FROM chosen
      WHERE sr.id = $1 AND sr.workspace_id = $2
      RETURNING sr.id
    )
    SELECT
      (SELECT id FROM upd) AS run_id,
      chosen.quantity::numeric(18,6) AS quantity,
      chosen.rate_id::bigint AS rate_id,
      chosen.credits::numeric(18,6) AS credits,
      ABS(chosen.credits)::numeric(18,6) AS credits_consumed_abs,
      chosen.has_event AS has_credit_event,
      chosen.inserted AS inserted_credit_event
    FROM chosen;
  `;

  const outRows = await sql(finalizeSql, [
    runId,
    workspaceId,
    platformKey,
    unit,
    eventType,
    PRICING_VERSION,
    normalizedBillingScope,
  ]);

  const row = outRows?.[0] || null;
  if (!row?.run_id) {
    throw new Error("finalizeIngestRun: failed to update search_runs");
  }

  try {
    await rebuildWorkspaceCreditBalances({ workspaceId });
  } catch (e) {
    logError(
      "billing_finalize_rebuild_balance_failed",
      { runId: Number(runId), workspaceId: Number(workspaceId) },
      e,
    );
  }

  logInfo("billing_finalize_saved_internal", {
    runId: Number(row.run_id),
    workspaceId: Number(workspaceId),
    billingScope: normalizedBillingScope,
    quantity: row.quantity != null ? Number(row.quantity) : null,
    creditsConsumedAbs:
      row.credits_consumed_abs != null
        ? Number(row.credits_consumed_abs)
        : null,
    insertedCreditEvent: Boolean(row.inserted_credit_event),
  });

  return {
    runId: Number(row.run_id),
    eventType,
    billingScope: normalizedBillingScope,
    quantity: row.quantity != null ? Number(row.quantity) : null,
    rateId: row.rate_id != null ? Number(row.rate_id) : null,
    credits: row.credits != null ? Number(row.credits) : null,
    creditsConsumedAbs:
      row.credits_consumed_abs != null
        ? Number(row.credits_consumed_abs)
        : null,
    hasCreditEvent: Boolean(row.has_credit_event),
    insertedCreditEvent: Boolean(row.inserted_credit_event),
    pricingVersion: PRICING_VERSION,
  };
}
