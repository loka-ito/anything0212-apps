import sql from "@/app/api/utils/sql";
import { getEffectiveSubscriptionState } from "@/app/api/utils/effectiveSubscription.js";

export async function getWorkspaceSubscription(workspaceId) {
  if (workspaceId == null) {
    return null;
  }

  const wid = String(workspaceId).trim();
  if (!wid) {
    return null;
  }

  // Prefer a minimal query (avoid hard assumptions), then enrich if possible.
  let sub = null;
  try {
    const rows = await sql(
      `SELECT *
       FROM workspace_subscriptions
       WHERE workspace_id = $1
       LIMIT 1`,
      [wid],
    );
    sub = rows?.[0] || null;
  } catch (e) {
    // Return a structured diagnostic object so callers can surface why it failed.
    const name = e?.name ? String(e.name) : "Error";
    const message = e?.message ? String(e.message) : String(e);
    console.error(
      "getWorkspaceSubscription: failed to read workspace_subscriptions",
      { name, message },
    );

    return {
      __fetchError: { name, message },
      __workspaceId: wid,
    };
  }

  // Optional plan enrichment (best-effort)
  if (sub && sub.plan_id != null) {
    try {
      const planRows = await sql(
        `SELECT id, code, name
         FROM plans
         WHERE id = $1
         LIMIT 1`,
        [sub.plan_id],
      );
      const plan = planRows?.[0] || null;
      if (plan) {
        sub = { ...sub, plan_code: plan.code, plan_name: plan.name };
      }
    } catch (e) {
      console.error("getWorkspaceSubscription: failed to read plans", e);
    }
  }

  return sub;
}

// Day4: paid workspace only
// Day5: this is intentionally separated so we can add Free/credits logic here.
export function isPaidActive(subscription) {
  const subscriptionState = getEffectiveSubscriptionState({
    status: subscription?.status ? String(subscription.status) : null,
    planCode: subscription?.plan_code ? String(subscription.plan_code) : null,
    currentPeriodEnd: subscription?.current_period_end || null,
  });
  return subscriptionState.hasActivePlan;
}

export async function requireActiveSubscription(workspaceId) {
  const subRaw = await getWorkspaceSubscription(workspaceId);

  const fetchFailed = !!subRaw?.__fetchError;
  const sub = fetchFailed ? null : subRaw;

  if (isPaidActive(sub)) {
    return { ok: true, subscription: sub };
  }

  const extra = {
    workspaceId: workspaceId == null ? null : workspaceId,
    subscriptionRowFound: !!sub,
    subscriptionFetchFailed: fetchFailed,
    subscriptionFetchErrorName: subRaw?.__fetchError?.name || null,
    subscriptionFetchErrorMessage: subRaw?.__fetchError?.message || null,

    status: sub?.status != null ? String(sub.status) : null,
    planId: sub?.plan_id ?? null,
    planCode: sub?.plan_code != null ? String(sub.plan_code) : null,
    planName: sub?.plan_name != null ? String(sub.plan_name) : null,
    currentPeriodStart: sub?.current_period_start ?? null,
    currentPeriodEnd: sub?.current_period_end ?? null,
    periodExpired: (() => {
      const subscriptionState = getEffectiveSubscriptionState({
        status: sub?.status ? String(sub.status) : null,
        planCode: sub?.plan_code ? String(sub.plan_code) : null,
        currentPeriodEnd: sub?.current_period_end || null,
      });
      return subscriptionState.periodExpired;
    })(),
    cancelAtPeriodEnd: sub?.cancel_at_period_end ?? null,
    stripeCustomerId: sub?.stripe_customer_id ?? null,
    stripeSubscriptionId: sub?.stripe_subscription_id ?? null,
  };

  return {
    ok: false,
    response: Response.json(
      {
        success: false,
        error: {
          code: "NO_ACTIVE_PLAN",
          message:
            extra.periodExpired === true
              ? "請求期間が終了しているため利用できません。オーナーにお問い合わせください。"
              : "有効なプランがありません。オーナーにお問い合わせください。",
          extra,
        },
      },
      { status: 403 },
    ),
  };
}
