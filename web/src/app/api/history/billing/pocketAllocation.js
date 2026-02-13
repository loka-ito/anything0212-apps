import sql from "@/app/api/utils/sql";

export async function getPocketBalances(workspaceId) {
  const pocketRows = await sql(
    `SELECT pocket, period_start, period_end, credits
     FROM workspace_credit_balances
     WHERE workspace_id = $1
       AND credits > 0
     ORDER BY
       CASE WHEN pocket = 'monthly' THEN 0 ELSE 1 END ASC,
       period_end ASC`,
    [workspaceId],
  );

  return (pocketRows || []).map((r) => ({
    pocket: r?.pocket ? String(r.pocket) : null,
    periodStart: r?.period_start ? new Date(r.period_start) : null,
    periodEnd: r?.period_end ? new Date(r.period_end) : null,
    credits: r?.credits != null ? Number(r.credits) : 0,
  }));
}

export function filterPocketsByMode(pockets, isTrialing) {
  const allowedPockets = isTrialing
    ? new Set(["trial"])
    : new Set(["monthly", "purchased"]);

  return pockets.filter((r) => r?.pocket && allowedPockets.has(r.pocket));
}

export function calculateTotalAvailable(pockets) {
  return pockets.reduce((acc, r) => {
    const v = Number.isFinite(r.credits) ? r.credits : 0;
    return acc + Math.max(v, 0);
  }, 0);
}

export function allocateFromPockets(pockets, needAbs, allowedPockets) {
  const need = Number(needAbs);
  if (!Number.isFinite(need) || need <= 0) return [];

  // ✅ NEW: pockets が空のまま allocate しようとしたら明示的に落とす
  if ((!Array.isArray(pockets) || pockets.length === 0) && need > 0) {
    const err = new Error(`ALLOCATE_FROM_POCKETS_EMPTY (need=${need})`);
    err.code = "ALLOCATE_FROM_POCKETS_EMPTY";
    throw err;
  }

  let remaining = need;
  const deductions = [];

  for (const r of pockets) {
    if (remaining <= 0) break;
    if (!r.pocket || !allowedPockets.has(r.pocket)) {
      continue;
    }
    if (!r.periodStart || Number.isNaN(r.periodStart.getTime())) continue;
    if (!r.periodEnd || Number.isNaN(r.periodEnd.getTime())) continue;
    if (!Number.isFinite(r.credits) || r.credits <= 0) continue;

    const take = Math.min(r.credits, remaining);
    if (take <= 0) continue;

    deductions.push({
      pocket: r.pocket,
      period_start: r.periodStart.toISOString(),
      period_end: r.periodEnd.toISOString(),
      amount: -take,
    });

    r.credits -= take;
    remaining -= take;
  }

  if (remaining > 0) {
    throw new Error(`残高不足（need=${need}, remaining=${remaining}）`);
  }

  return deductions;
}
