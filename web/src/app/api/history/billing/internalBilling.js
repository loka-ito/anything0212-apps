import { getCreditRateRow } from "./creditRates";
import {
  calculateBillableCounts,
  calculateCreditsConsumed,
  buildBillingMeta,
} from "./billingCalculations";
import { executeBillingTransaction } from "./billingExecution";
import { validateInternalBalance } from "./balanceValidation";
import { PRICING_VERSION } from "./constants";

export async function executeInternalBilling({
  runId,
  workspaceId,
  platformKey,
  normalizedBillingScope,
  results,
  creators,
}) {
  await validateInternalBalance({
    workspaceId,
    runId,
    creditsConsumedAbs: 0, // Will be calculated below
  });

  const { postsBillableCount, creatorsBillableCount } = calculateBillableCounts(
    results,
    creators,
    normalizedBillingScope,
  );

  const postRate = await getCreditRateRow({
    platform: platformKey,
    unit: "post",
  });
  const creatorRate = await getCreditRateRow({
    platform: platformKey,
    unit: "creator",
  });

  const postsCalc = calculateCreditsConsumed(
    postsBillableCount,
    postRate.creditsPerUnit,
  );
  const creatorsCalc = calculateCreditsConsumed(
    creatorsBillableCount,
    creatorRate.creditsPerUnit,
  );

  const creditsConsumedAbs =
    postsCalc.creditsConsumedAbs + creatorsCalc.creditsConsumedAbs;

  // Validate balance with actual amount
  await validateInternalBalance({
    workspaceId,
    runId,
    creditsConsumedAbs,
  });

  const commonMeta = {
    runId,
    platform: platformKey,
    pricingVersion: PRICING_VERSION,
    billingMode: "internal",
  };

  const postMeta = buildBillingMeta({
    ...commonMeta,
    unit: "post",
    billableCount: postsBillableCount,
    creditsPerUnit: postRate.creditsPerUnit,
    credits: postsCalc.credits,
    creditsConsumedAbs: postsCalc.creditsConsumedAbs,
  });

  const creatorMeta = buildBillingMeta({
    ...commonMeta,
    unit: "creator",
    billableCount: creatorsBillableCount,
    creditsPerUnit: creatorRate.creditsPerUnit,
    credits: creatorsCalc.credits,
    creditsConsumedAbs: creatorsCalc.creditsConsumedAbs,
  });

  await executeBillingTransaction({
    runId,
    workspaceId,
    postsBillableCount,
    postRateId: postRate.rateId,
    postsCredits: postsCalc.credits,
    postMeta,
    creatorsBillableCount,
    creatorRateId: creatorRate.rateId,
    creatorsCredits: creatorsCalc.credits,
    creatorMeta,
    creditsConsumedAbs,
  });
}
