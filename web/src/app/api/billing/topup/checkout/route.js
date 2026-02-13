import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { getPublicBaseUrlFromRequest } from "@/app/api/utils/sendVerificationEmail";
import { ensureWorkspaceCreditsFresh } from "@/app/api/utils/creditsPockets";
import { getEffectiveSubscriptionState } from "@/app/api/utils/effectiveSubscription.js";
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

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

async function getWorkspaceRole({ workspaceId, userId }) {
  const rows = await sql(
    `SELECT role
     FROM workspace_members
     WHERE workspace_id = $1 AND user_id = $2
     LIMIT 1`,
    [Number(workspaceId), String(userId)],
  );

  const role = rows?.[0]?.role ? String(rows[0].role) : null;
  return role;
}

async function getOrCreateStripeCustomerId({ workspaceId }) {
  const rows = await sql(
    `SELECT stripe_customer_id
     FROM workspace_subscriptions
     WHERE workspace_id = $1
     LIMIT 1`,
    [Number(workspaceId)],
  );

  const existing = rows?.[0]?.stripe_customer_id
    ? String(rows[0].stripe_customer_id)
    : null;
  if (existing) {
    return existing;
  }

  const customer = await stripe.customers.create({
    metadata: {
      workspace_id: String(workspaceId),
    },
  });

  const cid = customer?.id ? String(customer.id) : null;
  if (!cid) {
    throw new Error("Stripe customerの作成に失敗しました");
  }

  // Webhook reverse-lookup needs this.
  await sql(
    `INSERT INTO workspace_subscriptions (
       workspace_id,
       stripe_customer_id,
       status,
       updated_at
     ) VALUES ($1, $2, 'inactive', now())
     ON CONFLICT (workspace_id)
     DO UPDATE SET
       stripe_customer_id = EXCLUDED.stripe_customer_id,
       updated_at = now()`,
    [Number(workspaceId), cid],
  );

  return cid;
}

async function pickDefaultTopupPriceId() {
  // Prefer the standard 1,000 credits pack.
  const preferred = await sql(
    `SELECT stripe_price_id, credits_amount
     FROM stripe_credit_prices
     WHERE is_active = true
       AND credits_amount = 1000
     ORDER BY updated_at DESC
     LIMIT 1`,
  );

  const first = preferred?.[0] || null;
  if (first?.stripe_price_id) {
    return {
      priceId: String(first.stripe_price_id),
      creditsAmount: Number(first.credits_amount),
    };
  }

  // Fallback: any active pack.
  const fallback = await sql(
    `SELECT stripe_price_id, credits_amount
     FROM stripe_credit_prices
     WHERE is_active = true
     ORDER BY credits_amount ASC
     LIMIT 1`,
  );

  const f = fallback?.[0] || null;
  if (f?.stripe_price_id) {
    return {
      priceId: String(f.stripe_price_id),
      creditsAmount: Number(f.credits_amount),
    };
  }

  return null;
}

export async function POST(request) {
  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;

  const workspaceId = ctx.workspaceId;
  const userId = ctx.userId;

  // Owner only
  try {
    const role = await getWorkspaceRole({ workspaceId, userId });
    if (role !== "owner") {
      return jsonError(403, "FORBIDDEN", "オーナーのみが購入できます。", {
        role,
      });
    }
  } catch (e) {
    console.error("billing/topup/checkout: role check failed", e);
    return jsonError(500, "ROLE_CHECK_FAILED", "権限の確認に失敗しました。");
  }

  // Keep subscription status fresh (auto status transition / pocket cleanup).
  try {
    await ensureWorkspaceCreditsFresh({ workspaceId: Number(workspaceId) });
  } catch (e) {
    console.error(
      "billing/topup/checkout: ensureWorkspaceCreditsFresh failed",
      e,
    );
  }

  // Internal / trialing / no_active_plan
  try {
    const subRows = await sql(
      `SELECT ws.status, ws.current_period_end, p.code AS plan_code
       FROM workspace_subscriptions ws
       LEFT JOIN plans p ON p.id = ws.plan_id
       WHERE ws.workspace_id = $1
       LIMIT 1`,
      [Number(workspaceId)],
    );
    const subscriptionState = getEffectiveSubscriptionState({
      status: subRows?.[0]?.status ? String(subRows[0].status) : null,
      planCode: subRows?.[0]?.plan_code ? String(subRows[0].plan_code) : null,
      currentPeriodEnd: subRows?.[0]?.current_period_end || null,
    });

    if (subscriptionState.isInternal) {
      return jsonError(
        403,
        "INTERNAL_PLAN",
        "Internalプランでは追加購入できません。",
      );
    }

    if (subscriptionState.isTrialing) {
      return jsonError(
        409,
        "TRIALING",
        "トライアル期間中は追加購入できません。",
      );
    }

    if (!subscriptionState.isActive) {
      return jsonError(
        403,
        "NO_ACTIVE_PLAN",
        subscriptionState.periodExpired
          ? "請求期間が終了しているため利用できません。オーナーにお問い合わせください。"
          : "有効なプランがありません。オーナーにお問い合わせください。",
        {
          status: subscriptionState.status,
          effectiveStatus: subscriptionState.effectiveStatus,
          periodExpired: subscriptionState.periodExpired,
        },
      );
    }
  } catch (e) {
    console.error(
      "billing/topup/checkout: failed to read subscription status",
      e,
    );
    return jsonError(
      500,
      "SUBSCRIPTION_CHECK_FAILED",
      "プラン状態の確認に失敗しました。時間をおいて再度お試しください。",
    );
  }

  const pack = await pickDefaultTopupPriceId();
  if (!pack?.priceId) {
    return jsonError(
      500,
      "TOPUP_PRICE_NOT_CONFIGURED",
      "追加購入の設定が見つかりません。stripe_credit_prices に price を登録してください。",
    );
  }

  try {
    const baseUrl = getPublicBaseUrlFromRequest(request, { strict: true });
    const customerId = await getOrCreateStripeCustomerId({ workspaceId });

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer: customerId,
      line_items: [{ price: pack.priceId, quantity: 1 }],
      success_url: `${baseUrl}/settings/billing?topup=success`,
      cancel_url: `${baseUrl}/settings/billing?topup=cancel`,
      metadata: {
        workspace_id: String(workspaceId),
        price_id: pack.priceId,
        // Optional: used only in non-production fallback.
        credits_amount: String(pack.creditsAmount),
      },
    });

    return Response.json({ success: true, url: session.url });
  } catch (e) {
    console.error(
      "billing/topup/checkout: failed to create checkout session",
      e,
    );
    return jsonError(
      500,
      "CHECKOUT_CREATE_FAILED",
      e?.message || "Checkoutの作成に失敗しました。",
    );
  }
}
