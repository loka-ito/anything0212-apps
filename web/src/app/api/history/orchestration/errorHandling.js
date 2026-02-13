import { updateSearchRunStatus } from "../searchRun";
import { releaseRunReservation } from "../billing/runReservation";

export async function handleIngestError({
  error,
  runId,
  workspaceId,
  currentPhase,
  formatWarningLines,
}) {
  console.error("ingestRun error:", error);

  const errCode =
    error && typeof error === "object" && error.code
      ? String(error.code)
      : null;
  const rawMessage =
    error && typeof error === "object" && error.message
      ? String(error.message)
      : String(error || "");

  // ✅ NEW: BALANCE_CACHE_MISSING は FAILED にせず、必ず最終状態へ収束させる
  if (runId && errCode === "BALANCE_CACHE_MISSING") {
    try {
      await releaseRunReservation({
        runId,
        workspaceId,
        billingScope: "posts",
        reason: "ingest_error_balance_cache_missing",
      });
    } catch (releaseErr) {
      console.error("ingestRun: failed to release reservation", releaseErr);
    }

    const raw =
      error && typeof error === "object" && error.stack
        ? String(error.stack)
        : error?.message
          ? String(error.message)
          : String(error || "Unknown error");

    const phaseTag = currentPhase ? `[phase=${currentPhase}] ` : "";
    const warnText = formatWarningLines ? "\n" + formatWarningLines() : "";
    const message = (phaseTag + raw + warnText).slice(0, 4000);

    // WARN 扱いで確定（SAVING/RUNNINGのまま放置しない）
    await updateSearchRunStatus(
      runId,
      workspaceId,
      "saved_with_warnings",
      message,
    );

    throw error;
  }

  // クレジット不足の技術メッセージを UI 向けに読みやすくする
  if (
    runId &&
    (errCode === "ALLOCATE_FROM_POCKETS_EMPTY" ||
      errCode === "INSUFFICIENT_ALLOCATABLE_CREDITS" ||
      errCode === "SUBSCRIPTION_PERIOD_EXPIRED" ||
      errCode === "NO_ACTIVE_PLAN" ||
      rawMessage.includes("残高不足"))
  ) {
    try {
      await releaseRunReservation({
        runId,
        workspaceId,
        billingScope: "posts",
        reason: "ingest_error_credit_related",
      });
    } catch (releaseErr) {
      console.error("ingestRun: failed to release reservation", releaseErr);
    }

    const needMatch = rawMessage.match(
      /(?:need|required)=([0-9]+(?:\.[0-9]+)?)/i,
    );
    const needText = needMatch?.[1] || null;
    const friendly =
      errCode === "SUBSCRIPTION_PERIOD_EXPIRED"
        ? "請求期間が終了しているため実行を確定できません。プラン状態を更新してください。"
        : errCode === "NO_ACTIVE_PLAN"
          ? "有効なプランがないため実行を確定できません。プラン状態を確認してください。"
          : needText
            ? `クレジット残高が不足しています（必要クレジット: ${needText}）。`
            : "クレジット残高が不足しています。";

    const phaseTag = currentPhase ? `[phase=${currentPhase}] ` : "";
    await updateSearchRunStatus(
      runId,
      workspaceId,
      "saved_with_warnings",
      phaseTag + friendly,
    );
    throw error;
  }

  if (runId) {
    try {
      await releaseRunReservation({
        runId,
        workspaceId,
        billingScope: "posts",
        reason: "ingest_error_failed",
      });
    } catch (releaseErr) {
      console.error("ingestRun: failed to release reservation", releaseErr);
    }

    const raw =
      error && typeof error === "object" && error.stack
        ? String(error.stack)
        : error?.message
          ? String(error.message)
          : String(error || "Unknown error");

    const phaseTag = currentPhase ? `[phase=${currentPhase}] ` : "";
    const warnText = formatWarningLines ? "\n" + formatWarningLines() : "";
    const message = (phaseTag + raw + warnText).slice(0, 4000);

    await updateSearchRunStatus(runId, workspaceId, "failed", message);
  }

  throw error;
}

export async function handleChunkError({
  error,
  runId,
  workspaceId,
  currentPhase,
  formatWarningLines,
}) {
  console.error("ingestRunChunk error:", error);

  const raw =
    error && typeof error === "object" && error.stack
      ? String(error.stack)
      : error?.message
        ? String(error.message)
        : String(error || "Unknown error");

  const phaseTag = currentPhase ? `[phase=${currentPhase}] ` : "";
  const warnText = formatWarningLines ? "\n" + formatWarningLines() : "";
  const message = (phaseTag + raw + warnText).slice(0, 4000);

  try {
    await releaseRunReservation({
      runId,
      workspaceId,
      billingScope: "posts",
      reason: "ingest_chunk_failed",
    });
    await updateSearchRunStatus(runId, workspaceId, "failed", message);
  } catch (e) {
    console.error("ingestRunChunk: failed to write run failure", e);
  }

  throw error;
}
