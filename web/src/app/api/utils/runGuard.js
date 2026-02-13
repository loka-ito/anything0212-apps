import sql from "@/app/api/utils/sql";
import { getWorkspaceAvailableBalance, getCreditRate } from "./creditsPockets";

// ✅ Workspace単位の「同時実行1つ」ロック判定（残高チェックなし）
// - sources 実行中 / 他のRUN実行中なら、別の処理（例: 手動登録）も開始させないために使う
export async function guardWorkspaceSingleRun({ workspaceId }) {
  const wid = Number(workspaceId);

  if (!wid || Number.isNaN(wid) || wid <= 0) {
    return {
      ok: false,
      blockReason: "invalid_workspace",
      message: "無効なworkspaceIDです",
    };
  }

  // ✅ アクティブ集合は ('running', 'queued', 'saving')
  const runningRows = await sql(
    `SELECT id, status FROM search_runs 
     WHERE workspace_id = $1 
       AND status IN ('running', 'queued', 'saving') 
     LIMIT 1`,
    [wid],
  );

  if (runningRows.length > 0) {
    return {
      ok: false,
      blockReason: "another_run_is_running",
      message:
        "他の実行が進行中のため開始できません。完了後に再度お試しください。",
    };
  }

  return { ok: true };
}

/**
 * ✅ RUN 開始前のガード処理
 * - 同時実行チェック（workspace単位で1RUN制限）
 * - 残高チェック（required > available なら blocked）
 *
 * @param {object} params
 * @param {number} params.workspaceId
 * @param {string} params.platform - "instagram" | "tiktok" | "youtube" | "x"
 * @param {string} params.billingScope - "posts" | "creators"
 * @param {number} params.estimatedCount - 想定取得件数（投稿数 or クリエイター数）
 *
 * @returns {object} { ok: boolean, blockReason?: string, message?: string }
 */
export async function guardRunStart({
  workspaceId,
  platform,
  billingScope,
  estimatedCount,
}) {
  const wid = Number(workspaceId);
  const count = Number(estimatedCount);

  if (!wid || Number.isNaN(wid) || wid <= 0) {
    return {
      ok: false,
      blockReason: "invalid_workspace",
      message: "無効なworkspaceIDです",
    };
  }

  if (!Number.isFinite(count) || count <= 0) {
    return {
      ok: false,
      blockReason: "invalid_count",
      message: "取得件数を指定してください",
    };
  }

  // ✅ 1) 同時実行チェック（workspace単位で1RUN制限）
  // NOTE: アクティブ集合は ('running', 'queued', 'saving') で確定
  const runningRows = await sql(
    `SELECT id, status FROM search_runs 
     WHERE workspace_id = $1 
       AND status IN ('running', 'queued', 'saving') 
     LIMIT 1`,
    [wid],
  );

  if (runningRows.length > 0) {
    return {
      ok: false,
      blockReason: "another_run_is_running",
      message:
        "他の実行が進行中のため開始できません。完了後に再度お試しください。",
    };
  }

  // ✅ 2) 残高チェック
  try {
    const {
      balance,
      isInternal,
      hasActivePlan,
      periodExpired,
      status,
      allowedPockets,
    } = await getWorkspaceAvailableBalance({
      workspaceId: wid,
    });

    // Internal プランは残高チェック不要
    if (isInternal) {
      // ✅ Phase1: observability only
      console.info("[guard] balance check", {
        workspaceId: wid,
        platform,
        billingScope,
        estimatedCount: count,
        required: null,
        available: balance,
        ok: true,
      });
      return { ok: true };
    }

    if (!hasActivePlan) {
      const message = periodExpired
        ? "請求期間が終了しているため開始できません。プラン状態を更新してください。"
        : "有効なプランがないため開始できません。プラン状態を確認してください。";
      console.info("[guard] balance check", {
        workspaceId: wid,
        platform,
        billingScope,
        estimatedCount: count,
        required: null,
        available: balance,
        ok: false,
        status,
        periodExpired: Boolean(periodExpired),
        allowedPockets,
      });
      return {
        ok: false,
        blockReason: "no_active_plan",
        message,
      };
    }

    // required 計算
    const unit = billingScope === "posts" ? "post" : "creator";
    const rate = await getCreditRate({ platform, unit });
    const required = count * rate.creditsPerUnit;

    const ok = Number.isFinite(balance) && balance >= required;

    // ✅ Phase1: 1行ログ（ロジックは変えない）
    console.info("[guard] balance check", {
      workspaceId: wid,
      platform,
      billingScope,
      estimatedCount: count,
      required,
      available: balance,
      ok,
      status,
      allowedPockets,
    });

    if (!ok) {
      return {
        ok: false,
        blockReason: "insufficient_credits",
        message: `残高不足のため開始できません（required=${required.toFixed(
          2,
        )}, available=${balance.toFixed(2)}）`,
      };
    }

    return { ok: true };
  } catch (error) {
    console.error("guardRunStart: balance check failed", error);
    return {
      ok: false,
      blockReason: "balance_check_failed",
      message: error?.message || "残高確認に失敗しました",
    };
  }
}
