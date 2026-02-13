import { updateSearchRunStatus } from "../searchRun";
import { getSubscriptionStatus, getBillingMode } from "./subscriptionUtils";
import { ensureCreditsFresh } from "./balanceValidation";
import { executeInternalBilling } from "./internalBilling";
import { executePocketBilling } from "./pocketBilling";
import { getRunReservation, releaseRunReservation } from "./runReservation";

export async function executeBilling({
  runId,
  workspaceId,
  platformKey,
  normalizedBillingScope,
  results,
  creators,
  hasCriticalWarnings,
}) {
  if (hasCriticalWarnings) {
    return; // Skip billing if critical warnings exist
  }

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
    const msg = periodExpired
      ? "請求期間が終了しているため実行できません。プラン状態を更新してください。"
      : "有効なプランがありません。オーナーにお問い合わせください。";
    await updateSearchRunStatus(runId, workspaceId, "failed", msg);
    throw new Error(msg);
  }

  if (isInternal) {
    await executeInternalBilling({
      runId,
      workspaceId,
      platformKey,
      normalizedBillingScope,
      results,
      creators,
    });
  } else {
    if (hasReservation) {
      await releaseRunReservation({
        runId,
        workspaceId,
        billingScope: normalizedBillingScope,
        reason: "finalize",
      });
    }
    await ensureCreditsFresh({ workspaceId, runId });
    await executePocketBilling({
      runId,
      workspaceId,
      platformKey,
      normalizedBillingScope,
      results,
      creators,
      isTrialing,
    });
  }
}
