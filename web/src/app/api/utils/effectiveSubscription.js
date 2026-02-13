function toDateOrNull(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function getEffectiveSubscriptionState({
  status,
  planCode,
  currentPeriodEnd,
  now = new Date(),
}) {
  const normalizedStatus = status ? String(status) : null;
  const normalizedPlanCode = planCode ? String(planCode) : null;
  const periodEnd = toDateOrNull(currentPeriodEnd);
  const nowDate = toDateOrNull(now) || new Date();

  const periodExpired = !!periodEnd && periodEnd.getTime() < nowDate.getTime();
  const isInternal = normalizedPlanCode === "internal";

  const shouldDowngradeToInactive =
    !isInternal &&
    periodExpired &&
    (normalizedStatus === "trialing" || normalizedStatus === "active");

  const effectiveStatus = shouldDowngradeToInactive
    ? "inactive"
    : normalizedStatus;

  const isTrialing = effectiveStatus === "trialing";
  const isActive = effectiveStatus === "active";
  const hasActivePlan = isInternal || isTrialing || isActive;

  return {
    status: normalizedStatus,
    planCode: normalizedPlanCode,
    periodEnd,
    periodExpired,
    isInternal,
    shouldDowngradeToInactive,
    effectiveStatus,
    isTrialing,
    isActive,
    hasActivePlan,
  };
}
