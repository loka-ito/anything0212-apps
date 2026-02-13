import sql from "@/app/api/utils/sql";
import { getEffectiveSubscriptionState } from "@/app/api/utils/effectiveSubscription.js";

function normalizePocket(p) {
  const v = String(p || "")
    .trim()
    .toLowerCase();
  if (v === "monthly" || v === "purchased" || v === "legacy" || v === "trial") {
    return v;
  }
  return null;
}

function toIsoOrNull(d) {
  if (!d) return null;
  try {
    return new Date(d).toISOString();
  } catch {
    return null;
  }
}

function addMonths(date, months) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  const copy = new Date(d.getTime());
  copy.setUTCMonth(copy.getUTCMonth() + Number(months));
  return copy;
}

async function getRateId({ platform, unit }) {
  const p = String(platform || "").trim();
  const u = String(unit || "").trim();

  const rows = await sql(
    `SELECT id
     FROM credit_rates
     WHERE platform = $1
       AND unit = $2
       AND effective_from <= now()
       AND (effective_to IS NULL OR effective_to > now())
     ORDER BY effective_from DESC
     LIMIT 1`,
    [p, u],
  );

  const id = rows?.[0]?.id != null ? Number(rows[0].id) : null;
  if (!id || !Number.isFinite(id)) {
    throw new Error(`credit_rates(${p}/${u}) not found`);
  }
  return id;
}

// ✅ NEW: minimal plan lookup (for Internal detection)
async function getPlanCodeForWorkspace(workspaceId) {
  const wid = Number(workspaceId);
  if (!Number.isFinite(wid) || wid <= 0) return null;

  try {
    const rows = await sql(
      `SELECT p.code AS plan_code
       FROM workspace_subscriptions ws
       LEFT JOIN plans p ON p.id = ws.plan_id
       WHERE ws.workspace_id = $1
       LIMIT 1`,
      [wid],
    );
    return rows?.[0]?.plan_code ? String(rows[0].plan_code) : null;
  } catch (e) {
    console.error("creditsPockets:getPlanCodeForWorkspace failed", e);
    return null;
  }
}

function isInternalPlan(planCode) {
  return planCode != null && String(planCode) === "internal";
}

export async function ensureMonthlyGrantForCurrentPeriod({ workspaceId }) {
  const wid = Number(workspaceId);
  if (!Number.isFinite(wid) || wid <= 0) {
    throw new Error("ensureMonthlyGrantForCurrentPeriod: invalid workspaceId");
  }

  // ✅ Internal: do not operate monthly pocket.
  const planCode = await getPlanCodeForWorkspace(wid);
  if (isInternalPlan(planCode)) {
    return { didInsert: false, reason: "internal_plan" };
  }

  const rows = await sql(
    `SELECT
        ws.status,
        ws.current_period_start,
        ws.current_period_end,
        ws.plan_id,
        p.credits_included
     FROM workspace_subscriptions ws
     LEFT JOIN plans p ON p.id = ws.plan_id
     WHERE ws.workspace_id = $1
     LIMIT 1`,
    [wid],
  );

  const row = rows?.[0] || null;
  const status = row?.status ? String(row.status) : null;
  if (status !== "active") {
    return { didInsert: false, reason: "inactive" };
  }

  const periodStart = row?.current_period_start
    ? new Date(row.current_period_start)
    : null;
  const periodEnd = row?.current_period_end
    ? new Date(row.current_period_end)
    : null;

  if (
    !periodStart ||
    Number.isNaN(periodStart.getTime()) ||
    !periodEnd ||
    Number.isNaN(periodEnd.getTime())
  ) {
    return { didInsert: false, reason: "missing_period" };
  }

  const creditsIncludedRaw = row?.credits_included;
  const creditsIncluded =
    creditsIncludedRaw != null ? Number(creditsIncludedRaw) : 0;
  if (!Number.isFinite(creditsIncluded) || creditsIncluded <= 0) {
    return { didInsert: false, reason: "no_monthly_credits" };
  }

  const rateId = await getRateId({ platform: "system", unit: "credits" });

  const idempotencyKey = `monthly_grant:${wid}:${periodStart.toISOString()}:${periodEnd.toISOString()}`;

  const meta = {
    pocket: "monthly",
    period_start: periodStart.toISOString(),
    period_end: periodEnd.toISOString(),
    billing_cycle_source: "stripe_workspace_subscriptions",
  };

  const insertRows = await sql(
    `INSERT INTO credit_events (
       workspace_id,
       user_id,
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
     ) VALUES (
       $1,
       NULL,
       'monthly_credits_granted',
       $2,
       $3,
       $4,
       $5::jsonb,
       NULL,
       'system',
       NULL,
       $6,
       $7,
       $8,
       $9
     )
     ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
     RETURNING id`,
    [
      wid,
      creditsIncluded,
      rateId,
      creditsIncluded,
      JSON.stringify(meta),
      "monthly",
      periodStart,
      periodEnd,
      idempotencyKey,
    ],
  );

  const didInsert = (insertRows || []).length > 0;
  return { didInsert, periodStart, periodEnd, creditsIncluded };
}

// ✅ NEW: trial credits grant (14 days / 300 credits) as pocket='trial'
export async function ensureTrialGrantForCurrentPeriod({ workspaceId }) {
  const wid = Number(workspaceId);
  if (!Number.isFinite(wid) || wid <= 0) {
    throw new Error("ensureTrialGrantForCurrentPeriod: invalid workspaceId");
  }

  // ✅ Internal: do not operate trial pocket.
  const planCode = await getPlanCodeForWorkspace(wid);
  if (isInternalPlan(planCode)) {
    return { didInsert: false, reason: "internal_plan" };
  }

  // ✅ Prevent duplicate trial grants per workspace (avoid granted=600).
  const existingTrialGrant = await sql(
    `SELECT 1
     FROM credit_events
     WHERE workspace_id = $1
       AND event_type = 'trial_credits_granted'
     LIMIT 1`,
    [wid],
  );
  if ((existingTrialGrant || []).length > 0) {
    return { didInsert: false, reason: "already_granted" };
  }

  const rows = await sql(
    `SELECT ws.status, ws.current_period_start, ws.current_period_end
     FROM workspace_subscriptions ws
     WHERE ws.workspace_id = $1
     LIMIT 1`,
    [wid],
  );

  const row = rows?.[0] || null;
  const status = row?.status ? String(row.status) : null;
  if (status !== "trialing") {
    return { didInsert: false, reason: "not_trialing" };
  }

  const periodStart = row?.current_period_start
    ? new Date(row.current_period_start)
    : null;
  const periodEnd = row?.current_period_end
    ? new Date(row.current_period_end)
    : null;

  if (
    !periodStart ||
    Number.isNaN(periodStart.getTime()) ||
    !periodEnd ||
    Number.isNaN(periodEnd.getTime())
  ) {
    return { didInsert: false, reason: "missing_period" };
  }

  const TRIAL_LIMIT = 300;
  const rateId = await getRateId({ platform: "system", unit: "credits" });

  const idempotencyKey = `trial_grant:${wid}:${periodStart.toISOString()}:${periodEnd.toISOString()}`;

  const meta = {
    pocket: "trial",
    period_start: periodStart.toISOString(),
    period_end: periodEnd.toISOString(),
    trial_limit: TRIAL_LIMIT,
    trial_source: "stripe_workspace_subscriptions",
  };

  const insertRows = await sql(
    `INSERT INTO credit_events (
       workspace_id,
       user_id,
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
     ) VALUES (
       $1,
       NULL,
       'trial_credits_granted',
       $2,
       $3,
       $4,
       $5::jsonb,
       NULL,
       'system',
       NULL,
       'trial',
       $6,
       $7,
       $8
     )
     ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
     RETURNING id`,
    [
      wid,
      TRIAL_LIMIT,
      rateId,
      TRIAL_LIMIT,
      JSON.stringify(meta),
      periodStart,
      periodEnd,
      idempotencyKey,
    ],
  );

  return { didInsert: (insertRows || []).length > 0, periodStart, periodEnd };
}

export async function expirePocketsForWorkspace({ workspaceId }) {
  const wid = Number(workspaceId);
  if (!Number.isFinite(wid) || wid <= 0) {
    throw new Error("expirePocketsForWorkspace: invalid workspaceId");
  }

  // ✅ Internal: do not expire/forfeit any pockets.
  const planCode = await getPlanCodeForWorkspace(wid);
  if (isInternalPlan(planCode)) {
    return [];
  }

  // IMPORTANT:
  // We rebuild the cache first so we can expire based on the *effective* remaining
  // balance per pocket period (including deducted_balances / forfeited_pockets, etc).
  // This prevents double-decrement bugs like "forfeited purchased" later also expiring.
  await rebuildWorkspaceCreditBalances({ workspaceId: wid });

  const rateId = await getRateId({ platform: "system", unit: "credits" });

  const expired = await sql(
    `SELECT pocket, period_start, period_end, credits
     FROM workspace_credit_balances
     WHERE workspace_id = $1
       AND pocket IN ('monthly','purchased','trial')
       AND credits > 0
       AND period_end < now()
     ORDER BY period_end ASC`,
    [wid],
  );

  const results = [];

  for (const row of expired || []) {
    const pocket = normalizePocket(row?.pocket);
    if (
      !pocket ||
      (pocket !== "monthly" && pocket !== "purchased" && pocket !== "trial")
    ) {
      continue;
    }

    const periodStart = row?.period_start ? new Date(row.period_start) : null;
    const periodEnd = row?.period_end ? new Date(row.period_end) : null;
    const balance = row?.credits != null ? Number(row.credits) : 0;

    if (!periodStart || Number.isNaN(periodStart.getTime())) continue;
    if (!periodEnd || Number.isNaN(periodEnd.getTime())) continue;
    if (!Number.isFinite(balance) || balance <= 0) continue;

    const eventType =
      pocket === "monthly"
        ? "monthly_credits_expired"
        : pocket === "purchased"
          ? "purchased_credits_expired"
          : "trial_credits_expired";

    const idempotencyKey = `expire:${pocket}:${wid}:${periodStart.toISOString()}:${periodEnd.toISOString()}`;

    const meta = {
      pocket,
      period_start: periodStart.toISOString(),
      period_end: periodEnd.toISOString(),
      expired_amount: -balance,
    };

    const inserted = await sql(
      `INSERT INTO credit_events (
         workspace_id,
         user_id,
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
       ) VALUES (
         $1,
         NULL,
         $2,
         0,
         $3,
         $4,
         $5::jsonb,
         NULL,
         'system',
         NULL,
         $6,
         $7,
         $8,
         $9
       )
       ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
       RETURNING id`,
      [
        wid,
        eventType,
        rateId,
        -balance,
        JSON.stringify(meta),
        pocket,
        periodStart,
        periodEnd,
        idempotencyKey,
      ],
    );

    results.push({
      eventType,
      pocket,
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
      expiredAmount: balance,
      didInsert: (inserted || []).length > 0,
    });
  }

  return results;
}

// ✅ NEW: expire any remaining trial credits immediately when subscription becomes active.
export async function expireTrialCreditsIfPresent({ workspaceId }) {
  const wid = Number(workspaceId);
  if (!Number.isFinite(wid) || wid <= 0) {
    throw new Error("expireTrialCreditsIfPresent: invalid workspaceId");
  }

  // ✅ Internal: do not operate trial pocket.
  const planCode = await getPlanCodeForWorkspace(wid);
  if (isInternalPlan(planCode)) {
    return { didInsert: false, reason: "internal_plan" };
  }

  const rows = await sql(
    `SELECT pocket, period_start, period_end, credits
     FROM workspace_credit_balances
     WHERE workspace_id = $1
       AND pocket = 'trial'
       AND credits > 0
     ORDER BY period_end ASC`,
    [wid],
  );

  if (!rows.length) {
    return { didInsert: false, reason: "no_trial_balance" };
  }

  const starts = rows
    .map((r) => (r?.period_start ? new Date(r.period_start) : null))
    .filter((d) => d && !Number.isNaN(d.getTime()));
  const ends = rows
    .map((r) => (r?.period_end ? new Date(r.period_end) : null))
    .filter((d) => d && !Number.isNaN(d.getTime()));

  const minStart = starts.length
    ? new Date(Math.min(...starts.map((d) => d.getTime())))
    : null;
  const maxEnd = ends.length
    ? new Date(Math.max(...ends.map((d) => d.getTime())))
    : null;

  if (!minStart || !maxEnd) {
    return { didInsert: false, reason: "missing_period" };
  }

  const idempotencyKey = `expire:trial:${wid}:${minStart.toISOString()}:${maxEnd.toISOString()}`;

  const total = rows.reduce((sum, r) => {
    const v = r?.credits != null ? Number(r.credits) : 0;
    return sum + (Number.isFinite(v) ? v : 0);
  }, 0);

  if (!Number.isFinite(total) || total <= 0) {
    return { didInsert: false, reason: "no_positive_balance" };
  }

  const expiredPockets = rows.map((r) => ({
    pocket: "trial",
    period_start: r?.period_start
      ? new Date(r.period_start).toISOString()
      : null,
    period_end: r?.period_end ? new Date(r.period_end).toISOString() : null,
    amount: r?.credits != null ? Number(r.credits) : 0,
  }));

  const rateId = await getRateId({ platform: "system", unit: "credits" });

  const meta = {
    pocket: "trial",
    period_start: minStart.toISOString(),
    period_end: maxEnd.toISOString(),
    expired_pockets: expiredPockets,
    totalAmount: total,
    expire_reason: "subscription_became_active",
  };

  const inserted = await sql(
    `INSERT INTO credit_events (
       workspace_id,
       user_id,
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
     ) VALUES (
       $1,
       NULL,
       'trial_credits_expired',
       0,
       $2,
       $3,
       $4::jsonb,
       NULL,
       'system',
       NULL,
       'trial',
       $5,
       $6,
       $7
     )
     ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
     RETURNING id`,
    [
      wid,
      rateId,
      -total,
      JSON.stringify(meta),
      minStart,
      maxEnd,
      idempotencyKey,
    ],
  );

  return { didInsert: (inserted || []).length > 0, idempotencyKey };
}

// ✅ NEW: purchased credits forfeit at subscription end (current_period_end)
export async function forfeitPurchasedCreditsOnCancellation({
  workspaceId,
  subscriptionPeriodEnd,
}) {
  const wid = Number(workspaceId);
  if (!Number.isFinite(wid) || wid <= 0) {
    throw new Error(
      "forfeitPurchasedCreditsOnCancellation: invalid workspaceId",
    );
  }

  // ✅ Internal: do not operate purchased pocket.
  const planCode = await getPlanCodeForWorkspace(wid);
  if (isInternalPlan(planCode)) {
    return { didInsert: false, reason: "internal_plan" };
  }

  const pe = subscriptionPeriodEnd ? new Date(subscriptionPeriodEnd) : null;
  if (!pe || Number.isNaN(pe.getTime())) {
    throw new Error(
      "forfeitPurchasedCreditsOnCancellation: invalid subscriptionPeriodEnd",
    );
  }

  const rows = await sql(
    `SELECT pocket, period_start, period_end, credits
     FROM workspace_credit_balances
     WHERE workspace_id = $1
       AND pocket = 'purchased'
       AND credits > 0
       AND (period_end IS NULL OR period_end > now())
     ORDER BY period_end ASC`,
    [wid],
  );

  if (!rows.length) {
    return { didInsert: false, reason: "no_purchased_balance" };
  }

  const total = rows.reduce((sum, r) => {
    const v = r?.credits != null ? Number(r.credits) : 0;
    return sum + (Number.isFinite(v) ? v : 0);
  }, 0);

  if (!Number.isFinite(total) || total <= 0) {
    return { didInsert: false, reason: "no_positive_balance" };
  }

  const idempotencyKey = `forfeit:purchased:${wid}:${pe.toISOString()}`;

  const forfeitedPockets = rows.map((r) => ({
    pocket: "purchased",
    period_start: r?.period_start
      ? new Date(r.period_start).toISOString()
      : null,
    period_end: r?.period_end ? new Date(r.period_end).toISOString() : null,
    amount: r?.credits != null ? Number(r.credits) : 0,
  }));

  const rateId = await getRateId({ platform: "system", unit: "credits" });

  const meta = {
    subscription_current_period_end: pe.toISOString(),
    forfeited_pockets: forfeitedPockets,
    totalAmount: total,
  };

  const inserted = await sql(
    `INSERT INTO credit_events (
       workspace_id,
       user_id,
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
     ) VALUES (
       $1,
       NULL,
       'purchased_credits_forfeited',
       0,
       $2,
       $3,
       $4::jsonb,
       NULL,
       'system',
       NULL,
       NULL,
       NULL,
       NULL,
       $5
     )
     ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
     RETURNING id`,
    [wid, rateId, -total, JSON.stringify(meta), idempotencyKey],
  );

  return { didInsert: (inserted || []).length > 0, idempotencyKey };
}

export async function rebuildWorkspaceCreditBalances({ workspaceId }) {
  const wid = Number(workspaceId);
  if (!Number.isFinite(wid) || wid <= 0) {
    throw new Error("rebuildWorkspaceCreditBalances: invalid workspaceId");
  }

  // ✅ Internal: pocket cache is not used. Clear any stale cached rows.
  const planCode = await getPlanCodeForWorkspace(wid);
  if (isInternalPlan(planCode)) {
    await sql(`DELETE FROM workspace_credit_balances WHERE workspace_id = $1`, [
      wid,
    ]);
    return { workspaceId: wid, rows: 0, cleared: true };
  }

  // 1) Start from pocket-tagged events (grants/purchases/expirations/migrations/positive adjustments, etc)
  const pocketRows = await sql(
    `SELECT pocket, period_start, period_end, credits
     FROM credit_events
     WHERE workspace_id = $1
       AND pocket IN ('monthly','purchased','trial')
       AND period_start IS NOT NULL
       AND period_end IS NOT NULL`,
    [wid],
  );

  // Key: pocket|period_start_iso
  const buckets = new Map();
  const ensureBucket = ({ pocket, periodStartIso, periodEndIso }) => {
    const key = `${pocket}|${periodStartIso}`;
    const existing = buckets.get(key);
    if (existing) return existing;
    const bucket = {
      pocket,
      periodStartIso,
      periodEndIso,
      credits: 0,
    };
    buckets.set(key, bucket);
    return bucket;
  };

  for (const r of pocketRows || []) {
    const pocket = normalizePocket(r?.pocket);
    if (!pocket) continue;

    const ps = r?.period_start ? new Date(r.period_start) : null;
    const pe = r?.period_end ? new Date(r.period_end) : null;
    if (
      !ps ||
      Number.isNaN(ps.getTime()) ||
      !pe ||
      Number.isNaN(pe.getTime())
    ) {
      continue;
    }

    const credits = r?.credits != null ? Number(r.credits) : 0;
    if (!Number.isFinite(credits) || credits === 0) continue;

    const b = ensureBucket({
      pocket,
      periodStartIso: ps.toISOString(),
      periodEndIso: pe.toISOString(),
    });
    b.credits += credits;
  }

  // 2) Apply deductions recorded as meta.deducted_balances
  const deductionRows = await sql(
    `SELECT id, event_type, pocket, period_start, period_end, meta
     FROM credit_events
     WHERE workspace_id = $1
       AND meta ? 'deducted_balances'`,
    [wid],
  );

  for (const r of deductionRows || []) {
    // ✅ If billed event has typed pocket/period columns, ignore meta.deducted_balances
    // (prevents double counting while keeping meta compatible).
    const eventType = r?.event_type ? String(r.event_type) : null;
    const hasTypedPocket =
      r?.pocket != null &&
      r?.period_start != null &&
      r?.period_end != null &&
      (eventType === "search_run_posts_billed" ||
        eventType === "search_run_creators_billed");

    if (hasTypedPocket) {
      continue;
    }

    const meta = r?.meta && typeof r.meta === "object" ? r.meta : null;
    const arr = Array.isArray(meta?.deducted_balances)
      ? meta.deducted_balances
      : [];

    for (const d of arr) {
      const pocket = normalizePocket(d?.pocket);
      if (
        !pocket ||
        (pocket !== "monthly" && pocket !== "purchased" && pocket !== "trial")
      ) {
        continue;
      }

      const psIso = toIsoOrNull(d?.period_start);
      const peIso = toIsoOrNull(d?.period_end);
      const amount = d?.amount != null ? Number(d.amount) : 0;

      if (!psIso || !peIso) continue;
      if (!Number.isFinite(amount) || amount === 0) continue;

      // amount is expected to be negative for deductions.
      const b = ensureBucket({
        pocket,
        periodStartIso: psIso,
        periodEndIso: peIso,
      });
      b.credits += amount;
    }
  }

  // ✅ NEW: Apply purchased forfeits recorded as meta.forfeited_pockets
  const forfeitRows = await sql(
    `SELECT meta
     FROM credit_events
     WHERE workspace_id = $1
       AND meta ? 'forfeited_pockets'`,
    [wid],
  );

  for (const r of forfeitRows || []) {
    const meta = r?.meta && typeof r.meta === "object" ? r.meta : null;
    const arr = Array.isArray(meta?.forfeited_pockets)
      ? meta.forfeited_pockets
      : [];

    for (const f of arr) {
      const pocket = normalizePocket(f?.pocket);
      if (!pocket || pocket !== "purchased") continue;

      const psIso = toIsoOrNull(f?.period_start);
      const peIso = toIsoOrNull(f?.period_end);
      const amount = f?.amount != null ? Number(f.amount) : 0;

      if (!psIso || !peIso) continue;
      if (!Number.isFinite(amount) || amount <= 0) continue;

      const b = ensureBucket({
        pocket,
        periodStartIso: psIso,
        periodEndIso: peIso,
      });
      b.credits -= amount;
    }
  }

  // ✅ NEW: Apply trial expirations recorded as meta.expired_pockets (aggregate)
  const expiredMetaRows = await sql(
    `SELECT pocket, period_start, period_end, meta
     FROM credit_events
     WHERE workspace_id = $1
       AND meta ? 'expired_pockets'`,
    [wid],
  );

  for (const r of expiredMetaRows || []) {
    const hasTypedBucket =
      normalizePocket(r?.pocket) &&
      r?.period_start != null &&
      r?.period_end != null;

    if (hasTypedBucket) {
      continue;
    }

    const meta = r?.meta && typeof r.meta === "object" ? r.meta : null;
    const arr = Array.isArray(meta?.expired_pockets)
      ? meta.expired_pockets
      : [];

    for (const f of arr) {
      const pocket = normalizePocket(f?.pocket);
      if (!pocket || pocket !== "trial") continue;

      const psIso = toIsoOrNull(f?.period_start);
      const peIso = toIsoOrNull(f?.period_end);
      const amount = f?.amount != null ? Number(f.amount) : 0;

      if (!psIso || !peIso) continue;
      if (!Number.isFinite(amount) || amount <= 0) continue;

      const b = ensureBucket({
        pocket,
        periodStartIso: psIso,
        periodEndIso: peIso,
      });
      b.credits -= amount;
    }
  }

  const finalRows = Array.from(buckets.values())
    .filter((b) => Number.isFinite(b.credits) && b.credits > 0)
    .sort((a, b) => {
      if (a.pocket !== b.pocket) {
        return a.pocket === "monthly" ? -1 : 1;
      }
      return a.periodEndIso.localeCompare(b.periodEndIso);
    });

  await sql.transaction((txn) => {
    const queries = [];
    queries.push(
      txn(`DELETE FROM workspace_credit_balances WHERE workspace_id = $1`, [
        wid,
      ]),
    );

    for (const row of finalRows) {
      queries.push(
        txn(
          `INSERT INTO workspace_credit_balances (
             workspace_id,
             pocket,
             credits,
             period_start,
             period_end,
             created_at,
             updated_at
           ) VALUES ($1,$2,$3,$4,$5,now(),now())`,
          [
            wid,
            row.pocket,
            row.credits,
            new Date(row.periodStartIso),
            new Date(row.periodEndIso),
          ],
        ),
      );
    }

    return queries;
  });

  return { workspaceId: wid, rows: finalRows.length };
}

export async function ensureWorkspaceCreditsFresh({ workspaceId }) {
  const wid = Number(workspaceId);
  if (!Number.isFinite(wid) || wid <= 0) {
    throw new Error("ensureWorkspaceCreditsFresh: invalid workspaceId");
  }

  // ✅ Internal: NOOP (but clear cache to avoid accidental pocket usage elsewhere)
  const planCode = await getPlanCodeForWorkspace(wid);
  if (isInternalPlan(planCode)) {
    await sql(`DELETE FROM workspace_credit_balances WHERE workspace_id = $1`, [
      wid,
    ]);
    return { ok: true, skipped: "internal_plan" };
  }

  const subRows = await sql(
    `SELECT status, current_period_end
     FROM workspace_subscriptions
     WHERE workspace_id = $1
     LIMIT 1`,
    [wid],
  );

  const sub = subRows?.[0] || null;
  const subscriptionState = getEffectiveSubscriptionState({
    status: sub?.status ? String(sub.status) : null,
    planCode,
    currentPeriodEnd: sub?.current_period_end || null,
  });

  if (subscriptionState.shouldDowngradeToInactive) {
    await sql(
      `UPDATE workspace_subscriptions
       SET status = 'inactive',
           updated_at = now()
       WHERE workspace_id = $1
         AND status IN ('trialing', 'active')
         AND current_period_end IS NOT NULL
         AND current_period_end < now()`,
      [wid],
    );
  }

  if (subscriptionState.isTrialing) {
    await ensureTrialGrantForCurrentPeriod({ workspaceId: wid });
  }

  if (subscriptionState.isActive) {
    await ensureMonthlyGrantForCurrentPeriod({ workspaceId: wid });
  }

  await expirePocketsForWorkspace({ workspaceId: wid });

  // Ensure cache exists before the state-based actions below.
  await rebuildWorkspaceCreditBalances({ workspaceId: wid });

  if (subscriptionState.isActive) {
    await expireTrialCreditsIfPresent({ workspaceId: wid });
  }

  if (subscriptionState.periodExpired && subscriptionState.periodEnd) {
    await forfeitPurchasedCreditsOnCancellation({
      workspaceId: wid,
      subscriptionPeriodEnd: subscriptionState.periodEnd,
    });
  }

  await rebuildWorkspaceCreditBalances({ workspaceId: wid });
  return { ok: true };
}

export async function allocateDeductionsFromCache({ workspaceId, amountAbs }) {
  const wid = Number(workspaceId);
  const need = Number(amountAbs);
  if (!Number.isFinite(wid) || wid <= 0) {
    throw new Error("allocateDeductionsFromCache: invalid workspaceId");
  }
  if (!Number.isFinite(need) || need <= 0) {
    return { ok: true, deductions: [], remaining: 0 };
  }

  const rows = await sql(
    `SELECT pocket, period_start, period_end, credits
     FROM workspace_credit_balances
     WHERE workspace_id = $1
       AND credits > 0
     ORDER BY
       CASE WHEN pocket = 'monthly' THEN 0 ELSE 1 END ASC,
       period_end ASC`,
    [wid],
  );

  let remaining = need;
  const deductions = [];

  for (const r of rows || []) {
    if (remaining <= 0) break;

    const pocket = normalizePocket(r?.pocket);
    if (!pocket || (pocket !== "monthly" && pocket !== "purchased")) continue;

    const ps = r?.period_start ? new Date(r.period_start) : null;
    const pe = r?.period_end ? new Date(r.period_end) : null;
    const available = r?.credits != null ? Number(r.credits) : 0;

    if (
      !ps ||
      Number.isNaN(ps.getTime()) ||
      !pe ||
      Number.isNaN(pe.getTime())
    ) {
      continue;
    }
    if (!Number.isFinite(available) || available <= 0) continue;

    const take = Math.min(available, remaining);
    if (take <= 0) continue;

    deductions.push({
      pocket,
      period_start: ps.toISOString(),
      period_end: pe.toISOString(),
      amount: -take,
    });

    remaining -= take;
  }

  const ok = remaining <= 0;
  return { ok, deductions, remaining };
}

export async function applyDeductionsToCache({ workspaceId, deductions }) {
  const wid = Number(workspaceId);
  if (!Number.isFinite(wid) || wid <= 0) {
    throw new Error("applyDeductionsToCache: invalid workspaceId");
  }
  const arr = Array.isArray(deductions) ? deductions : [];
  if (!arr.length) return { ok: true };

  await sql.transaction((txn) => {
    const queries = [];

    for (const d of arr) {
      const pocket = normalizePocket(d?.pocket);
      const ps = d?.period_start ? new Date(d.period_start) : null;
      const delta = d?.amount != null ? Number(d.amount) : 0;

      if (!pocket || !ps || Number.isNaN(ps.getTime())) continue;
      if (!Number.isFinite(delta) || delta === 0) continue;

      // delta is negative for deductions.
      queries.push(
        txn(
          `UPDATE workspace_credit_balances
           SET credits = GREATEST(credits + $1, 0),
               updated_at = now()
           WHERE workspace_id = $2
             AND pocket = $3
             AND period_start = $4`,
          [delta, wid, pocket, ps],
        ),
      );

      queries.push(
        txn(
          `DELETE FROM workspace_credit_balances
           WHERE workspace_id = $1
             AND pocket = $2
             AND period_start = $3
             AND credits <= 0`,
          [wid, pocket, ps],
        ),
      );
    }

    return queries;
  });

  return { ok: true };
}

export function computePurchasedPeriodForGrant({ startAt, monthsValid }) {
  const start = startAt ? new Date(startAt) : new Date();
  const end = addMonths(start, monthsValid);
  return {
    periodStart: start,
    periodEnd: end,
  };
}

/**
 * workspace の「実行可能残高」を取得
 * - Trialing: trial pocket のみ
 * - Active: monthly + purchased pockets
 * - Internal: 無限
 */
export async function getWorkspaceAvailableBalance({ workspaceId }) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("getWorkspaceAvailableBalance: invalid workspaceId");
  }

  const subRows = await sql(
    `SELECT ws.status, ws.current_period_end, p.code AS plan_code
     FROM workspace_subscriptions ws
     LEFT JOIN plans p ON p.id = ws.plan_id
     WHERE ws.workspace_id = $1
     LIMIT 1`,
    [wid],
  );

  const subscriptionState = getEffectiveSubscriptionState({
    status: subRows?.[0]?.status ? String(subRows[0].status) : null,
    planCode: subRows?.[0]?.plan_code ? String(subRows[0].plan_code) : null,
    currentPeriodEnd: subRows?.[0]?.current_period_end || null,
  });

  if (subscriptionState.isInternal) {
    return {
      balance: Infinity,
      isInternal: true,
      status: subscriptionState.effectiveStatus || "unknown",
      hasActivePlan: true,
      periodExpired: false,
      allowedPockets: ["all"],
    };
  }

  // 期限切れ/失効を pocket 側に反映してから判定する
  await ensureWorkspaceCreditsFresh({ workspaceId: wid });

  const isTrialing = subscriptionState.isTrialing;
  const isActive = subscriptionState.isActive;
  const hasActivePlan = subscriptionState.hasActivePlan;

  if (!hasActivePlan) {
    return {
      balance: 0,
      isInternal: false,
      status: subscriptionState.effectiveStatus || "none",
      hasActivePlan: false,
      periodExpired: subscriptionState.periodExpired,
      allowedPockets: [],
    };
  }

  const allowedPockets = isTrialing ? ["trial"] : ["monthly", "purchased"];
  const balRows = await sql(
    `SELECT COALESCE(SUM(credits), 0)::numeric(18,6) AS balance
     FROM workspace_credit_balances
     WHERE workspace_id = $1
       AND credits > 0
       AND pocket = ANY($2::text[])`,
    [wid, allowedPockets],
  );

  const balance =
    balRows?.[0]?.balance != null ? Number(balRows[0].balance) : 0;

  return {
    balance: Number.isFinite(balance) ? balance : 0,
    isInternal: false,
    status: subscriptionState.effectiveStatus,
    hasActivePlan: true,
    periodExpired: false,
    allowedPockets,
  };
}

/**
 * ✅ NEW: 単価取得（外部から使えるように公開）
 *
 * @returns { rateId: number, creditsPerUnit: number }
 */
export async function getCreditRate({ platform, unit }) {
  const p = String(platform || "")
    .toLowerCase()
    .trim();
  const u = String(unit || "")
    .toLowerCase()
    .trim();

  if (!["instagram", "tiktok", "youtube", "x"].includes(p)) {
    throw new Error(`Invalid platform: ${p}`);
  }
  if (!["post", "creator"].includes(u)) {
    throw new Error(`Invalid unit: ${u}`);
  }

  const rows = await sql(
    `SELECT id, credits_per_unit
     FROM credit_rates
     WHERE platform = $1
       AND unit = $2
       AND effective_from <= now()
       AND (effective_to IS NULL OR effective_to > now())
     ORDER BY effective_from DESC
     LIMIT 1`,
    [p, u],
  );

  const row = rows?.[0];
  if (!row) {
    throw new Error(`Credit rate not found: platform=${p}, unit=${u}`);
  }

  return {
    rateId: Number(row.id),
    creditsPerUnit: Number(row.credits_per_unit),
  };
}
