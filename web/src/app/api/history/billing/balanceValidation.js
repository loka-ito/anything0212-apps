import sql from "@/app/api/utils/sql";
import { ensureWorkspaceCreditsFresh } from "@/app/api/utils/creditsPockets";
import { updateSearchRunStatus } from "../searchRun";

export async function validateInternalBalance({
  workspaceId,
  runId,
  creditsConsumedAbs,
}) {
  const balRows = await sql(
    `SELECT COALESCE(SUM(credits), 0)::numeric(18,6) AS balance
     FROM credit_events
     WHERE workspace_id = $1`,
    [workspaceId],
  );
  const totalAvailable =
    balRows?.[0]?.balance != null ? Number(balRows[0].balance) : 0;
  const required = Number(creditsConsumedAbs);

  if (!Number.isFinite(totalAvailable) || totalAvailable < required) {
    const msg = `残高不足のため実行を確定できません（required=${required}, available=${totalAvailable}）。`;
    await updateSearchRunStatus(runId, workspaceId, "failed", msg);
    throw new Error(msg);
  }
}

export async function ensureCreditsFresh({ workspaceId, runId }) {
  try {
    await ensureWorkspaceCreditsFresh({ workspaceId });
  } catch (e) {
    const msg =
      e?.message || "クレジット状態の同期に失敗しました（失効/付与の整合）。";
    await updateSearchRunStatus(runId, workspaceId, "failed", msg);
    throw new Error(msg);
  }
}

export async function validatePocketBalance({
  workspaceId,
  runId,
  totalAvailable,
  creditsConsumedAbs,
}) {
  // ✅ Diagnostics: log pocket cache + credit_events snapshot before deciding
  const wid = Number(workspaceId);

  const balanceRowsBefore = await sql(
    `SELECT pocket, period_start, period_end, credits
     FROM workspace_credit_balances
     WHERE workspace_id = $1
     ORDER BY pocket ASC, period_end ASC`,
    [wid],
  );

  const normalizedBefore = (balanceRowsBefore || []).map((r) => ({
    pocket: r?.pocket ? String(r.pocket) : null,
    periodStart: r?.period_start
      ? new Date(r.period_start).toISOString()
      : null,
    periodEnd: r?.period_end ? new Date(r.period_end).toISOString() : null,
    credits: r?.credits != null ? Number(r.credits) : 0,
  }));

  const totalAvailableBefore = normalizedBefore.reduce((sum, r) => {
    const v = Number(r?.credits || 0);
    return sum + (Number.isFinite(v) ? v : 0);
  }, 0);

  const creditEventsSumRows = await sql(
    `SELECT COALESCE(SUM(credits), 0)::numeric(18,6) AS total
     FROM credit_events
     WHERE workspace_id = $1`,
    [wid],
  );

  const creditEventsTotal =
    creditEventsSumRows?.[0]?.total != null
      ? Number(creditEventsSumRows[0].total)
      : null;

  const deductionRows = await sql(
    `SELECT meta
     FROM credit_events
     WHERE workspace_id = $1
       AND meta ? 'deducted_balances'`,
    [wid],
  );

  const deductedByPocket = {};
  for (const row of deductionRows || []) {
    const meta = row?.meta && typeof row.meta === "object" ? row.meta : null;
    const arr = Array.isArray(meta?.deducted_balances)
      ? meta.deducted_balances
      : [];
    for (const d of arr) {
      const pocket = d?.pocket ? String(d.pocket) : "unknown";
      const amount = d?.amount != null ? Number(d.amount) : 0;
      if (!Number.isFinite(amount) || amount === 0) continue;
      deductedByPocket[pocket] = (deductedByPocket[pocket] || 0) + amount;
    }
  }

  console.info("[billing.validatePocketBalance] snapshot(before)", {
    runId,
    workspaceId: wid,
    creditsConsumedAbs,
    totalAvailableArg: totalAvailable,
    wcbRowCount: normalizedBefore.length,
    wcbTotalAvailable: totalAvailableBefore,
    wcbRows: normalizedBefore,
    creditEventsTotal,
    deductedByPocket,
  });

  let didEnsureCreditsFresh = false;
  let normalizedAfter = normalizedBefore;
  let totalAvailableAfter = totalAvailableBefore;

  const isEmptyCache = normalizedBefore.length === 0;
  if (isEmptyCache) {
    // ✅ Guard: cache が空なら、残高不足判定の直前で必ず再構築を試みる
    didEnsureCreditsFresh = true;

    try {
      await ensureWorkspaceCreditsFresh({ workspaceId: wid });
    } catch (e) {
      const msg =
        e?.message ||
        "クレジット残高キャッシュの再構築に失敗しました（ensureWorkspaceCreditsFresh）。";
      await updateSearchRunStatus(runId, wid, "failed", msg);
      throw new Error(msg);
    }

    const balanceRowsAfter = await sql(
      `SELECT pocket, period_start, period_end, credits
       FROM workspace_credit_balances
       WHERE workspace_id = $1
       ORDER BY pocket ASC, period_end ASC`,
      [wid],
    );

    normalizedAfter = (balanceRowsAfter || []).map((r) => ({
      pocket: r?.pocket ? String(r.pocket) : null,
      periodStart: r?.period_start
        ? new Date(r.period_start).toISOString()
        : null,
      periodEnd: r?.period_end ? new Date(r.period_end).toISOString() : null,
      credits: r?.credits != null ? Number(r.credits) : 0,
    }));

    totalAvailableAfter = normalizedAfter.reduce((sum, r) => {
      const v = Number(r?.credits || 0);
      return sum + (Number.isFinite(v) ? v : 0);
    }, 0);

    console.info("[billing.validatePocketBalance] snapshot(after_ensure)", {
      runId,
      workspaceId: wid,
      didEnsureCreditsFresh,
      wcbRowCount: normalizedAfter.length,
      wcbTotalAvailable: totalAvailableAfter,
      wcbRows: normalizedAfter,
    });

    if (!normalizedAfter.length) {
      const msg =
        "残高キャッシュ（workspace_credit_balances）が存在しない/再構築できません。" +
        " 残高同期（ensureWorkspaceCreditsFresh）と credit_events を確認してください。";
      const err = new Error(msg);
      err.code = "BALANCE_CACHE_MISSING";
      // ✅ Important: このケースはユーザー誤認を防ぐため available=0 を出さない。
      // ✅ run を FAILED に落とさない（ここでは updateSearchRunStatus しない）。
      throw err;
    }
  }

  const effectiveAvailable = totalAvailableAfter;

  if (Number.isFinite(creditsConsumedAbs) && creditsConsumedAbs > 0) {
    if (
      !Number.isFinite(effectiveAvailable) ||
      effectiveAvailable < creditsConsumedAbs
    ) {
      // ✅ balances が存在して「本当に不足」している場合のみ不足判定 + FAILED
      const msg = `残高不足のため実行を確定できません（required=${creditsConsumedAbs}, available=${effectiveAvailable}）。`;
      await updateSearchRunStatus(runId, wid, "failed", msg);
      throw new Error(msg);
    }
  }

  // ✅ NEW: 呼び出し側が「再構築が走ったか」「再構築後のavailableはいくつか」を判断できるように返す
  const fallbackTotalAvailable = Number(totalAvailable);
  const totalAvailableResolved = Number.isFinite(totalAvailableAfter)
    ? totalAvailableAfter
    : Number.isFinite(fallbackTotalAvailable)
      ? fallbackTotalAvailable
      : 0;

  return {
    refreshed: didEnsureCreditsFresh === true,
    totalAvailableAfter: totalAvailableResolved,
  };
}
