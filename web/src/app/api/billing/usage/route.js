import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { ensureWorkspaceCreditsFresh } from "@/app/api/utils/creditsPockets";
import { getEffectiveSubscriptionState } from "@/app/api/utils/effectiveSubscription.js";

function jsonError(status, code, message, extra = null) {
  return Response.json(
    {
      success: false,
      error: {
        code,
        message,
        ...(extra && typeof extra === "object" ? { extra } : {}),
      },
    },
    { status },
  );
}

function normalizePlanName(planCode, planName) {
  const code = planCode ? String(planCode).toLowerCase() : "";
  const name = planName ? String(planName) : "";

  if (name.includes("Pro")) return "Pro";
  if (name.includes("Team")) return "Team";
  if (code.includes("pro")) return "Pro";
  if (code.includes("team")) return "Team";

  return name || (planCode ? String(planCode) : "");
}

function mapEventToKind(eventType) {
  const t = eventType ? String(eventType) : "";
  if (t === "search_run_posts_billed" || t === "search_run_creators_billed") {
    return "run";
  }
  if (t === "credits_purchased") {
    return "purchase";
  }
  if (t === "purchased_credits_forfeited") {
    return "expiration";
  }
  if (
    t === "admin_credit_adjustment" ||
    t === "credit_adjustment" ||
    t.startsWith("migration_")
  ) {
    return "adjustment";
  }
  if (t === "monthly_credits_granted" || t === "trial_credits_granted") {
    return "adjustment";
  }
  if (
    t === "monthly_credits_expired" ||
    t === "purchased_credits_expired" ||
    t === "trial_credits_expired"
  ) {
    return "expiration";
  }
  return "adjustment";
}

function buildDisplayText(row) {
  const eventType = row?.event_type ? String(row.event_type) : "";
  const meta = row?.meta && typeof row.meta === "object" ? row.meta : {};

  if (
    eventType === "search_run_posts_billed" ||
    eventType === "search_run_creators_billed"
  ) {
    const platform = meta?.platform ? String(meta.platform) : "";
    const unit = meta?.unit ? String(meta.unit) : "";
    const unitLabel =
      unit === "post" ? "投稿" : unit === "creator" ? "クリエイター" : "";
    const parts = [];
    if (platform) parts.push(platform);
    if (unitLabel) parts.push(unitLabel);
    return parts.length ? parts.join(" / ") : "Run";
  }

  if (eventType === "credits_purchased") {
    return "追加購入";
  }

  if (eventType === "monthly_credits_granted") {
    return "今期の月次クレジット付与";
  }

  if (eventType === "trial_credits_granted") {
    return "無料トライアル付与";
  }

  if (eventType === "trial_credits_expired") {
    return "トライアル終了";
  }

  if (eventType === "monthly_credits_expired") {
    return "月次クレジット失効";
  }

  if (eventType === "purchased_credits_expired") {
    return "追加購入クレジット失効";
  }

  if (eventType === "purchased_credits_forfeited") {
    return "追加購入クレジット失効";
  }

  if (
    eventType === "admin_credit_adjustment" ||
    eventType === "credit_adjustment"
  ) {
    const reason = row?.reason ? String(row.reason) : "";
    return reason || "調整";
  }

  if (eventType.startsWith("migration_")) {
    return "残高移行";
  }

  const reason = row?.reason ? String(row.reason) : "";
  return reason || eventType || "";
}

export async function GET(request) {
  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;

  if (ctx.role !== "owner") {
    return jsonError(
      403,
      "FORBIDDEN",
      "このページはオーナーのみ利用できます。",
      {
        role: ctx.role,
      },
    );
  }

  const workspaceId = Number(ctx.workspaceId);

  // subscription + plan
  const subRows = await sql(
    `SELECT
       ws.status,
       ws.plan_id,
       ws.current_period_start,
       ws.current_period_end,
       p.code AS plan_code,
       p.name AS plan_name,
       p.credits_included
     FROM workspace_subscriptions ws
     LEFT JOIN plans p ON p.id = ws.plan_id
     WHERE ws.workspace_id = $1
     LIMIT 1`,
    [workspaceId],
  );

  const sub = subRows?.[0] || null;
  const status = sub?.status ? String(sub.status) : null;
  const planCode = sub?.plan_code ? String(sub.plan_code) : null;
  const planName = sub?.plan_name ? String(sub.plan_name) : null;
  const planDisplayName = normalizePlanName(planCode, planName);
  const subscriptionState = getEffectiveSubscriptionState({
    status,
    planCode,
    currentPeriodEnd: sub?.current_period_end || null,
  });
  const periodExpired = subscriptionState.periodExpired;

  const isInternal = subscriptionState.isInternal;

  // Keep the pocket state fresh so the numbers are stable for the owner.
  // ✅ Internal is pocketless; skip.
  if (!isInternal) {
    try {
      await ensureWorkspaceCreditsFresh({ workspaceId });
    } catch (e) {
      console.error("billing/usage: ensureWorkspaceCreditsFresh failed", e);
      // We intentionally do NOT fail hard; show best-effort numbers instead.
    }
  }

  // total balance (truth)
  const balRows = await sql(
    `SELECT COALESCE(SUM(credits), 0)::numeric(18,6) AS balance
     FROM credit_events
     WHERE workspace_id = $1`,
    [workspaceId],
  );

  const balanceTotalRaw = balRows?.[0]?.balance;
  const balanceTotal = balanceTotalRaw != null ? Number(balanceTotalRaw) : 0;

  // recent events (20)
  const recentRows = await sql(
    `SELECT id, event_type, credits, created_at, meta, reason
     FROM credit_events
     WHERE workspace_id = $1
     ORDER BY created_at DESC
     LIMIT 20`,
    [workspaceId],
  );

  const recent = (recentRows || []).map((r) => {
    const eventType = r?.event_type ? String(r.event_type) : "";
    const credits = r?.credits != null ? Number(r.credits) : 0;
    const kind = mapEventToKind(eventType);

    const amountAbs = Number.isFinite(credits) ? Math.abs(credits) : 0;
    const displayCredits = credits > 0 ? `+${amountAbs}` : `${amountAbs}`;

    return {
      id: r?.id != null ? String(r.id) : null,
      at: r?.created_at ? new Date(r.created_at).toISOString() : null,
      kind,
      description: buildDisplayText(r),
      displayCredits,
      creditsRaw: Number.isFinite(credits) ? credits : 0,
    };
  });

  // ✅ Internal: no progress / no pocket breakdown / no purchase CTA
  if (isInternal) {
    return Response.json({
      success: true,
      data: {
        workspaceId,
        role: ctx.role,
        subscriptionStatus: status,
        hasActiveSubscription: true,
        noActivePlan: false,
        isTrialing: false,
        isInternal: true,
        planName: planDisplayName || "Internal（社内検証用）",
        billingPeriod: { start: null, end: null },
        monthlyLimit: 0,
        cycleUsage: 0,
        trial: {
          limit: 300,
          used: 0,
          remaining: 0,
        },
        balanceTotal,
        breakdown: {
          monthlyRemaining: 0,
          purchasedRemaining: 0,
          purchasedNearestExpiry: null,
        },
        recent,
        canPurchaseCredits: false,
        topupConfigured: false,
        purchaseDisabledReason: "Internalプランでは追加購入できません",
      },
    });
  }

  const periodStart = sub?.current_period_start
    ? new Date(sub.current_period_start)
    : null;
  const periodEnd = sub?.current_period_end
    ? new Date(sub.current_period_end)
    : null;

  const creditsIncludedRaw = sub?.credits_included;
  const monthlyLimit =
    creditsIncludedRaw != null ? Number(creditsIncludedRaw) : 0;

  // run usage in current billing cycle
  let cycleUsage = 0;
  if (
    periodStart &&
    !Number.isNaN(periodStart.getTime()) &&
    periodEnd &&
    !Number.isNaN(periodEnd.getTime())
  ) {
    const usageRows = await sql(
      `SELECT COALESCE(SUM(-credits), 0)::numeric(18,6) AS used
       FROM credit_events
       WHERE workspace_id = $1
         AND event_type IN ('search_run_posts_billed', 'search_run_creators_billed')
         AND created_at >= $2
         AND created_at < $3`,
      [workspaceId, periodStart, periodEnd],
    );

    const usedRaw = usageRows?.[0]?.used;
    cycleUsage = usedRaw != null ? Number(usedRaw) : 0;
    if (!Number.isFinite(cycleUsage) || cycleUsage < 0) {
      cycleUsage = 0;
    }
  }

  // breakdown (use cache, but do it in SQL to avoid timestamp formatting pitfalls)
  let monthlyRemaining = 0;
  let purchasedRemaining = 0;
  let trialRemaining = 0;
  let purchasedNearestExpiry = null;

  try {
    if (
      periodStart &&
      !Number.isNaN(periodStart.getTime()) &&
      periodEnd &&
      !Number.isNaN(periodEnd.getTime())
    ) {
      const monthlyRows = await sql(
        `SELECT COALESCE(SUM(credits), 0)::numeric(18,6) AS credits
         FROM workspace_credit_balances
         WHERE workspace_id = $1
           AND pocket = 'monthly'
           AND period_start = $2
           AND period_end = $3`,
        [workspaceId, periodStart, periodEnd],
      );
      monthlyRemaining =
        monthlyRows?.[0]?.credits != null ? Number(monthlyRows[0].credits) : 0;
      if (!Number.isFinite(monthlyRemaining) || monthlyRemaining < 0) {
        monthlyRemaining = 0;
      }

      const trialRows = await sql(
        `SELECT COALESCE(SUM(credits), 0)::numeric(18,6) AS credits
         FROM workspace_credit_balances
         WHERE workspace_id = $1
           AND pocket = 'trial'
           AND period_start = $2
           AND period_end = $3`,
        [workspaceId, periodStart, periodEnd],
      );
      trialRemaining =
        trialRows?.[0]?.credits != null ? Number(trialRows[0].credits) : 0;
      if (!Number.isFinite(trialRemaining) || trialRemaining < 0) {
        trialRemaining = 0;
      }
    }

    const purchasedRows = await sql(
      `SELECT
         COALESCE(SUM(credits), 0)::numeric(18,6) AS credits,
         MIN(period_end) AS nearest_expiry
       FROM workspace_credit_balances
       WHERE workspace_id = $1
         AND pocket = 'purchased'
         AND credits > 0`,
      [workspaceId],
    );

    purchasedRemaining =
      purchasedRows?.[0]?.credits != null
        ? Number(purchasedRows[0].credits)
        : 0;
    if (!Number.isFinite(purchasedRemaining) || purchasedRemaining < 0) {
      purchasedRemaining = 0;
    }

    const pe = purchasedRows?.[0]?.nearest_expiry
      ? new Date(purchasedRows[0].nearest_expiry)
      : null;
    purchasedNearestExpiry = pe && !Number.isNaN(pe.getTime()) ? pe : null;
  } catch (e) {
    console.error("billing/usage: failed to read workspace_credit_balances", e);
  }

  const isTrialing = subscriptionState.isTrialing;
  const isActive = subscriptionState.isActive;
  const hasActiveSubscription = subscriptionState.hasActivePlan;
  const noActivePlan = !hasActiveSubscription;
  const allocatableBalance = isTrialing
    ? trialRemaining
    : isActive
      ? monthlyRemaining + purchasedRemaining
      : 0;
  const allocatableBalanceSafe =
    hasActiveSubscription && Number.isFinite(allocatableBalance)
      ? Math.max(0, allocatableBalance)
      : 0;

  let topupConfigured = false;
  try {
    const rows = await sql(
      `SELECT COUNT(*)::int AS cnt
       FROM stripe_credit_prices
       WHERE is_active = true`,
    );
    topupConfigured = Number(rows?.[0]?.cnt || 0) > 0;
  } catch (e) {
    console.error("billing/usage: failed to check stripe_credit_prices", e);
  }

  const canPurchaseCredits =
    subscriptionState.isActive &&
    !periodExpired &&
    ctx.role === "owner" &&
    topupConfigured;

  const purchaseDisabledReason = periodExpired
    ? "請求期間が終了しています。プラン状態を更新してください。"
    : !topupConfigured
      ? "追加購入の設定がまだ準備できていません"
      : isTrialing
        ? "トライアル期間中は追加購入できません"
        : null;

  const trialLimit = 300;

  return Response.json({
    success: true,
    data: {
      workspaceId,
      role: ctx.role,
      subscriptionStatus: subscriptionState.effectiveStatus,
      hasActiveSubscription,
      noActivePlan,
      isTrialing,
      periodExpired,
      planName: planDisplayName,
      billingPeriod: {
        start: periodStart ? periodStart.toISOString() : null,
        end: periodEnd ? periodEnd.toISOString() : null,
      },
      monthlyLimit,
      cycleUsage,
      trial: {
        limit: trialLimit,
        used: cycleUsage,
        remaining: trialRemaining,
      },
      balanceTotal,
      allocatableBalance: allocatableBalanceSafe,
      breakdown: {
        monthlyRemaining,
        purchasedRemaining,
        purchasedNearestExpiry: purchasedNearestExpiry
          ? purchasedNearestExpiry.toISOString()
          : null,
      },
      recent,
      canPurchaseCredits,
      topupConfigured,
      purchaseDisabledReason,
    },
  });
}
