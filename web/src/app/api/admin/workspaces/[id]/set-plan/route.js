import sql from "@/app/api/utils/sql";
import { requireAdmin } from "@/app/api/utils/adminGuard";

function jsonError(status, code, message, extra = null) {
  return Response.json(
    {
      success: false,
      error: {
        code,
        message,
        ...(extra && typeof extra === "object" ? { extra } : {}),
      },
    },
    { status },
  );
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

export async function POST(request, { params }) {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  const workspaceId = params?.id != null ? Number(params.id) : null;
  if (!Number.isFinite(workspaceId) || workspaceId <= 0) {
    return jsonError(400, "INVALID_WORKSPACE_ID", "workspace id が不正です。");
  }

  // ✅ Owner check (admin must be an owner of the workspace)
  try {
    const ownerRows = await sql(
      `SELECT 1
       FROM workspace_members
       WHERE workspace_id = $1
         AND role = 'owner'
         AND user_id = $2
       LIMIT 1`,
      [workspaceId, String(admin.userId)],
    );

    const isOwner = (ownerRows || []).length > 0;
    if (!isOwner) {
      return jsonError(
        403,
        "FORBIDDEN_NOT_OWNER",
        "このworkspaceのOwnerではないためプラン変更できません",
      );
    }
  } catch (e) {
    console.error("admin/workspaces/:id/set-plan: owner check failed", e);
    return jsonError(
      500,
      "OWNER_CHECK_FAILED",
      "Owner権限の確認に失敗しました。",
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const planCodeRaw = body?.planCode != null ? String(body.planCode) : "";
  const planCode = planCodeRaw.trim().toLowerCase();

  if (!planCode) {
    return jsonError(400, "PLAN_CODE_REQUIRED", "planCode は必須です。");
  }

  if (planCode !== "internal") {
    return jsonError(
      400,
      "UNSUPPORTED_PLAN",
      "現時点では internal のみ設定できます。",
      { planCode },
    );
  }

  // workspace exists?
  const wsRows = await sql(`SELECT id FROM workspaces WHERE id = $1 LIMIT 1`, [
    workspaceId,
  ]);
  if (!wsRows.length) {
    return jsonError(
      404,
      "WORKSPACE_NOT_FOUND",
      "workspace が見つかりません。",
    );
  }

  // plan exists?
  const planRows = await sql(
    `SELECT id, code, name
     FROM plans
     WHERE code = $1
     LIMIT 1`,
    [planCode],
  );

  const plan = planRows?.[0] || null;
  const planId = plan?.id != null ? Number(plan.id) : null;
  if (!planId || !Number.isFinite(planId)) {
    return jsonError(
      500,
      "PLAN_NOT_FOUND",
      "plans に internal が存在しません（migration を適用してください）。",
    );
  }

  // Upsert subscription row (stripe_* is always NULL for internal)
  try {
    await sql(
      `INSERT INTO workspace_subscriptions (
         workspace_id,
         plan_id,
         status,
         current_period_start,
         current_period_end,
         cancel_at_period_end,
         stripe_customer_id,
         stripe_subscription_id,
         updated_at
       ) VALUES (
         $1,$2,'active',now(),NULL,false,NULL,NULL,now()
       )
       ON CONFLICT (workspace_id)
       DO UPDATE SET
         plan_id = EXCLUDED.plan_id,
         status = 'active',
         current_period_start = now(),
         current_period_end = NULL,
         cancel_at_period_end = false,
         stripe_customer_id = NULL,
         stripe_subscription_id = NULL,
         updated_at = now()`,
      [workspaceId, planId],
    );
  } catch (e) {
    console.error(
      "admin/workspaces/:id/set-plan: subscription upsert failed",
      e,
    );
    return jsonError(
      500,
      "SUBSCRIPTION_UPSERT_FAILED",
      e?.message || "workspace_subscriptions の更新に失敗しました。",
    );
  }

  // Initial grant: once per workspace ever (idempotent)
  let didGrant = false;
  try {
    const rateId = await getAdjustmentRateId();
    const grantCredits = 100000;
    const idempotencyKey = `internal:grant:${workspaceId}`;

    const meta = {
      plan: "internal",
      initial_grant: true,
      granted_credits: grantCredits,
      granted_by_admin_user_id: String(admin.userId),
      at: new Date().toISOString(),
    };

    const inserted = await sql(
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
         idempotency_key
       ) VALUES (
         $1,
         $2,
         'internal_credits_granted',
         $3,
         $4,
         $5,
         $6::jsonb,
         NULL,
         'system',
         'Internal 初期付与',
         $7
       )
       ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
       RETURNING id`,
      [
        workspaceId,
        String(admin.userId),
        grantCredits,
        rateId,
        grantCredits,
        JSON.stringify(meta),
        idempotencyKey,
      ],
    );

    didGrant = (inserted || []).length > 0;
  } catch (e) {
    console.error("admin/workspaces/:id/set-plan: grant failed", e);
    return jsonError(
      500,
      "INTERNAL_GRANT_FAILED",
      e?.message || "Internal 初期クレジット付与に失敗しました。",
    );
  }

  return Response.json({
    success: true,
    data: {
      workspaceId,
      plan: { id: planId, code: plan.code, name: plan.name },
      didGrant,
      note: didGrant
        ? "Internal 初期クレジット（100,000）を付与しました"
        : "Internal 初期クレジットは既に付与済みです",
    },
  });
}
