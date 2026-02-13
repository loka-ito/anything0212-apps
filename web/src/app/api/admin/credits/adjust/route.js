import sql from "@/app/api/utils/sql";
import { requireAdmin } from "@/app/api/utils/adminGuard";
import {
  allocateDeductionsFromCache,
  applyDeductionsToCache,
  computePurchasedPeriodForGrant,
  ensureWorkspaceCreditsFresh,
  rebuildWorkspaceCreditBalances,
} from "@/app/api/utils/creditsPockets";

function normalizeSource(s) {
  const v = String(s || "").trim();
  return v ? v.slice(0, 60) : "admin_adjustment";
}

async function getAdjustmentRateId() {
  const rows = await sql(
    `SELECT id
     FROM credit_rates
     WHERE platform = 'adjustment'
       AND unit = 'manual'
       AND effective_from <= now()
       AND (effective_to IS NULL OR effective_to > now())
     ORDER BY effective_from DESC
     LIMIT 1`,
  );

  const id = rows?.[0]?.id != null ? Number(rows[0].id) : null;
  if (!id || !Number.isFinite(id)) {
    throw new Error("credit_rates(adjustment/manual) not found");
  }
  return id;
}

/**
 * POST /api/admin/credits/adjust
 *
 * Credit Sign Convention (統一ルール):
 * - 消費（課金・実行で減る分） = credit_events.credits は「マイナス」
 * - 付与/購入/返金（増える分） = credit_events.credits は「プラス」
 * - 残高計算: SELECT SUM(credits) FROM credit_events WHERE workspace_id = $1
 *
 * Repair後の差額調整の符号:
 * - 旧: 500クレジット消費（credit_events.credits=-500）
 * - 新: 300クレジット消費（credit_events.credits=-300）
 * - 引き過ぎた200を返す → deltaCredits=+200
 *
 * 一般化:
 * - 新 < 旧（消費が減った）→ 差額は「プラス」で返す
 * - 新 > 旧（消費が増えた）→ 差額は「マイナス」で追加で引く
 */
export async function POST(request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return admin.response;
  }

  let body;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const workspaceId = Number(body?.workspaceId);
  const deltaCredits = Number(body?.deltaCredits);
  const reasonRaw = body?.reason;
  const reason = String(reasonRaw || "").trim();
  const source = normalizeSource(body?.source);
  const runIdRaw = body?.runId;
  const runId =
    runIdRaw != null && String(runIdRaw).trim() !== ""
      ? Number(runIdRaw)
      : null;

  if (!Number.isFinite(workspaceId) || workspaceId <= 0) {
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_WORKSPACE_ID",
          message: "workspaceId が不正です。",
        },
      },
      { status: 400 },
    );
  }

  if (!Number.isFinite(deltaCredits) || deltaCredits === 0) {
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_DELTA_CREDITS",
          message: "deltaCredits は 0 以外の数値を指定してください。",
        },
      },
      { status: 400 },
    );
  }

  if (!reason) {
    return Response.json(
      {
        success: false,
        error: {
          code: "REASON_REQUIRED",
          message: "reason（調整理由）は必須です。",
        },
      },
      { status: 400 },
    );
  }

  // workspace existence check
  const wsRows = await sql(`SELECT id FROM workspaces WHERE id = $1 LIMIT 1`, [
    workspaceId,
  ]);
  if (!wsRows.length) {
    return Response.json(
      {
        success: false,
        error: {
          code: "WORKSPACE_NOT_FOUND",
          message: "指定された workspace が見つかりません。",
        },
      },
      { status: 404 },
    );
  }

  // run link (optional) - validate and force meta.runId when provided
  if (runId !== null) {
    if (!Number.isFinite(runId) || runId <= 0) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_RUN_ID",
            message: "runId が不正です。",
          },
        },
        { status: 400 },
      );
    }

    const runRows = await sql(
      `SELECT id FROM search_runs WHERE id = $1 AND workspace_id = $2 LIMIT 1`,
      [runId, workspaceId],
    );
    if (!runRows.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "RUN_NOT_FOUND",
            message:
              "指定された run が見つかりません（workspace不一致の可能性もあります）。",
          },
        },
        { status: 404 },
      );
    }
  }

  const at = new Date().toISOString();
  const actorUserId = String(admin.userId);

  // Keep credits pockets in a consistent state before we mutate.
  // - monthly grant is ensured from Stripe billing cycle (workspace_subscriptions)
  // - expired pockets are written as idempotent credit_events
  // - cache is rebuilt from credit_events
  try {
    await ensureWorkspaceCreditsFresh({ workspaceId });
  } catch (e) {
    console.error(
      "admin credits adjust: ensureWorkspaceCreditsFresh failed",
      e,
    );
    return Response.json(
      {
        success: false,
        error: {
          code: "CREDITS_SYNC_FAILED",
          message:
            e?.message ||
            "クレジット状態の同期に失敗しました（失効/付与の整合）。",
        },
      },
      { status: 500 },
    );
  }

  const baseMeta = {
    deltaCredits,
    reason,
    actorUserId,
    at,
    ...(runId !== null ? { runId } : {}),
  };

  let eventId = null;
  try {
    const rateId = await getAdjustmentRateId();

    if (deltaCredits > 0) {
      // + adjustment: always goes into purchased pocket (valid for 3 months)
      const { periodStart, periodEnd } = computePurchasedPeriodForGrant({
        startAt: new Date(),
        monthsValid: 3,
      });

      const meta = {
        ...baseMeta,
        pocket: "purchased",
        period_start: periodStart.toISOString(),
        period_end: periodEnd.toISOString(),
      };

      const rows = await sql(
        `INSERT INTO credit_events (
          workspace_id,
          user_id,
          event_type,
          quantity,
          rate_id,
          credits,
          meta,
          run_id,
          source,
          reason,
          pocket,
          period_start,
          period_end
        ) VALUES (
          $1,
          $2,
          'credit_adjustment',
          0,
          $3,
          $4,
          $5::jsonb,
          NULL,
          $6,
          $7,
          'purchased',
          $8,
          $9
        )
        RETURNING id`,
        [
          workspaceId,
          actorUserId,
          rateId,
          deltaCredits,
          JSON.stringify(meta),
          source,
          reason,
          periodStart,
          periodEnd,
        ],
      );

      eventId = rows?.[0]?.id != null ? Number(rows[0].id) : null;
    } else {
      // - adjustment: deduct from pockets (monthly -> purchased, nearest expiry first)
      const abs = Math.abs(deltaCredits);
      const { ok, deductions } = await allocateDeductionsFromCache({
        workspaceId,
        amountAbs: abs,
      });

      if (!ok) {
        return Response.json(
          {
            success: false,
            error: {
              code: "INSUFFICIENT_CREDITS",
              message:
                "残高不足のため減算できません（monthly→purchasedの順で引き落とし）。",
            },
          },
          { status: 409 },
        );
      }

      const meta = {
        ...baseMeta,
        deducted_balances: deductions,
      };

      const rows = await sql(
        `INSERT INTO credit_events (
          workspace_id,
          user_id,
          event_type,
          quantity,
          rate_id,
          credits,
          meta,
          run_id,
          source,
          reason
        ) VALUES (
          $1,
          $2,
          'credit_adjustment',
          0,
          $3,
          $4,
          $5::jsonb,
          NULL,
          $6,
          $7
        )
        RETURNING id`,
        [
          workspaceId,
          actorUserId,
          rateId,
          deltaCredits,
          JSON.stringify(meta),
          source,
          reason,
        ],
      );

      eventId = rows?.[0]?.id != null ? Number(rows[0].id) : null;

      // Apply to cache for immediate consistency; also safe because the event insert just happened.
      await applyDeductionsToCache({ workspaceId, deductions });
    }
  } catch (e) {
    console.error("admin credits adjust: failed", e);
    return Response.json(
      {
        success: false,
        error: {
          code: "ADJUST_FAILED",
          message: e?.message || "調整に失敗しました。",
        },
      },
      { status: 500 },
    );
  }

  // Rebuild cache from credit_events to guarantee consistency.
  try {
    await rebuildWorkspaceCreditBalances({ workspaceId });
  } catch (e) {
    console.error(
      "admin credits adjust: rebuildWorkspaceCreditBalances failed",
      e,
    );
  }

  // Optional: return updated balance for convenience
  let newBalance = null;
  try {
    const rows = await sql(
      `SELECT COALESCE(SUM(credits), 0)::numeric(18,6) AS balance
       FROM credit_events
       WHERE workspace_id = $1`,
      [workspaceId],
    );
    newBalance = rows?.[0]?.balance != null ? rows[0].balance : null;
  } catch {
    newBalance = null;
  }

  return Response.json({
    success: true,
    data: {
      workspaceId,
      deltaCredits,
      eventId,
      ...(newBalance != null ? { newBalance } : {}),
    },
  });
}
