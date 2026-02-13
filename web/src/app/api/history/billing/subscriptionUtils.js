import sql from "@/app/api/utils/sql";
import { getEffectiveSubscriptionState } from "@/app/api/utils/effectiveSubscription.js";

export async function getSubscriptionStatus(workspaceId) {
  try {
    const subRows = await sql(
      `SELECT ws.status, ws.current_period_end, p.code AS plan_code
       FROM workspace_subscriptions ws
       LEFT JOIN plans p ON p.id = ws.plan_id
       WHERE ws.workspace_id = $1
       LIMIT 1`,
      [workspaceId],
    );
    const subscriptionState = getEffectiveSubscriptionState({
      status: subRows?.[0]?.status ? String(subRows[0].status) : null,
      planCode: subRows?.[0]?.plan_code ? String(subRows[0].plan_code) : null,
      currentPeriodEnd: subRows?.[0]?.current_period_end || null,
    });

    return {
      subscriptionStatus: subscriptionState.effectiveStatus,
      rawSubscriptionStatus: subscriptionState.status,
      planCode: subscriptionState.planCode,
      currentPeriodEnd: subscriptionState.periodEnd,
      periodExpired: subscriptionState.periodExpired,
    };
  } catch (e) {
    console.error("billing_finalize: failed to load subscription status", e);
    return {
      subscriptionStatus: null,
      rawSubscriptionStatus: null,
      planCode: null,
      currentPeriodEnd: null,
      periodExpired: false,
    };
  }
}

export function getBillingMode(subscriptionStatus, planCode, currentPeriodEnd) {
  const subscriptionState = getEffectiveSubscriptionState({
    status: subscriptionStatus,
    planCode,
    currentPeriodEnd,
  });

  return {
    isInternal: subscriptionState.isInternal,
    isTrialing: subscriptionState.isTrialing,
    isActive: subscriptionState.isActive,
    periodExpired: subscriptionState.periodExpired,
  };
}
