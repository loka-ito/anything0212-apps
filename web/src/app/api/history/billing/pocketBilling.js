import { getCreditRateRow } from "./creditRates";
import {
  calculateBillableCounts,
  calculateCreditsConsumed,
  buildBillingMeta,
} from "./billingCalculations";
import { executeBillingTransaction } from "./billingExecution";
import { validatePocketBalance } from "./balanceValidation";
import {
  getPocketBalances,
  filterPocketsByMode,
  calculateTotalAvailable,
  allocateFromPockets,
} from "./pocketAllocation";
import { PRICING_VERSION } from "./constants";

export async function executePocketBilling({
  runId,
  workspaceId,
  platformKey,
  normalizedBillingScope,
  results,
  creators,
  isTrialing,
}) {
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

  // ✅ IMPORTANT: validatePocketBalance 内で cache を再構築した場合、pockets を必ず取り直す
  let pocketRows = await getPocketBalances(workspaceId);
  let working = filterPocketsByMode(pocketRows, isTrialing);
  let totalAvailable = calculateTotalAvailable(working);

  // ✅ Diagnostics: validatePocketBalance 内でも詳細ログを出すが、ここでも run 単位の状況を残す
  console.info("[billing.executePocketBilling] pre-validatePocketBalance", {
    runId,
    workspaceId,
    platformKey,
    normalizedBillingScope,
    isTrialing,
    postsBillableCount,
    creatorsBillableCount,
    postRate,
    creatorRate,
    creditsConsumedAbs,
    totalAvailable,
    pocketRowsCount: Array.isArray(pocketRows) ? pocketRows.length : 0,
  });

  const validation = await validatePocketBalance({
    workspaceId,
    runId,
    totalAvailable,
    creditsConsumedAbs,
  });

  if (validation?.refreshed) {
    pocketRows = await getPocketBalances(workspaceId);
    working = filterPocketsByMode(pocketRows, isTrialing);
    totalAvailable = calculateTotalAvailable(working);

    console.info(
      "[billing.executePocketBilling] refreshed pocketRows after ensure",
      {
        runId,
        workspaceId,
        totalAvailable,
        pocketRowsCount: Array.isArray(pocketRows) ? pocketRows.length : 0,
      },
    );
  }

  const allowedPockets = isTrialing
    ? new Set(["trial"])
    : new Set(["monthly", "purchased"]);

  // ✅ Always allocate using the latest `working` (after refresh if it happened)
  const postDeductions = allocateFromPockets(
    working,
    postsCalc.creditsConsumedAbs,
    allowedPockets,
  );
  const creatorDeductions = allocateFromPockets(
    working,
    creatorsCalc.creditsConsumedAbs,
    allowedPockets,
  );

  const commonMeta = {
    runId,
    platform: platformKey,
    pricingVersion: PRICING_VERSION,
  };

  const postMeta = buildBillingMeta({
    ...commonMeta,
    unit: "post",
    billableCount: postsBillableCount,
    creditsPerUnit: postRate.creditsPerUnit,
    credits: postsCalc.credits,
    creditsConsumedAbs: postsCalc.creditsConsumedAbs,
    deductions: postDeductions,
  });

  const creatorMeta = buildBillingMeta({
    ...commonMeta,
    unit: "creator",
    billableCount: creatorsBillableCount,
    creditsPerUnit: creatorRate.creditsPerUnit,
    credits: creatorsCalc.credits,
    creditsConsumedAbs: creatorsCalc.creditsConsumedAbs,
    deductions: creatorDeductions,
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
