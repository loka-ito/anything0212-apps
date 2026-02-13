export function calculateBillableCounts(results, creators, billingScope) {
  let postsBillableCount = 0;
  let creatorsBillableCount = 0;

  if (billingScope === "posts") {
    postsBillableCount = Array.isArray(results) ? results.length : 0;
    creatorsBillableCount = 0;
  } else if (billingScope === "creators") {
    postsBillableCount = 0;
    creatorsBillableCount = Array.isArray(creators) ? creators.length : 0;
  }

  return { postsBillableCount, creatorsBillableCount };
}

export function calculateCreditsConsumed(billableCount, creditsPerUnit) {
  const consumedAbs = Number(billableCount) * Number(creditsPerUnit);
  return {
    creditsConsumedAbs: consumedAbs,
    credits: -consumedAbs, // negative for consumption
  };
}

export function buildBillingMeta({
  runId,
  platform,
  pricingVersion,
  billingMode,
  unit,
  billableCount,
  creditsPerUnit,
  credits,
  creditsConsumedAbs,
  deductions = null,
}) {
  const meta = {
    runId,
    platform,
    pricingVersion,
    unit,
    billableCount,
    creditsPerUnit,
    credits,
    creditsConsumedAbs,
  };

  if (billingMode) {
    meta.billingMode = billingMode;
  }

  if (deductions) {
    meta.deducted_balances = deductions;
  }

  return JSON.stringify(meta);
}
