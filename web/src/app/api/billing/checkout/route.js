import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { getPublicBaseUrlFromRequest } from "@/app/api/utils/sendVerificationEmail";
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// workspace_membersからroleを取得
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

// Stripe Customer IDを取得または作成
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

  // 新規作成
  const customer = await stripe.customers.create({
    metadata: {
      workspace_id: String(workspaceId),
    },
  });

  const cid = customer?.id ? String(customer.id) : null;
  if (!cid) {
    throw new Error("Stripe customerの作成に失敗しました");
  }

  // Webhook逆引き用にstripe_customer_idを先に記録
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

export async function POST(request) {
  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;

  const workspaceId = ctx.workspaceId;
  const userId = ctx.userId;

  // owner only
  try {
    const role = await getWorkspaceRole({ workspaceId, userId });
    if (role !== "owner") {
      return Response.json(
        {
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "ownerのみが課金操作を行えます。",
          },
        },
        { status: 403 },
      );
    }
  } catch (e) {
    console.error("billing/checkout: failed to load role", e);
    return Response.json(
      {
        success: false,
        error: {
          code: "ROLE_CHECK_FAILED",
          message: "権限の確認に失敗しました。",
        },
      },
      { status: 500 },
    );
  }

  // ✅ Internal: never allow subscription checkout (no Stripe)
  try {
    const planRows = await sql(
      `SELECT p.code AS plan_code
       FROM workspace_subscriptions ws
       LEFT JOIN plans p ON p.id = ws.plan_id
       WHERE ws.workspace_id = $1
       LIMIT 1`,
      [Number(workspaceId)],
    );
    const planCode = planRows?.[0]?.plan_code
      ? String(planRows[0].plan_code)
      : null;
    if (planCode === "internal") {
      return Response.json(
        {
          success: false,
          error: {
            code: "INTERNAL_PLAN",
            message: "Internalプランでは課金操作はできません。",
          },
        },
        { status: 403 },
      );
    }
  } catch (e) {
    console.error("billing/checkout: failed to read plan", e);
  }

  const priceId = process.env.STRIPE_STARTER_PRICE_ID;
  if (!priceId) {
    return Response.json(
      {
        success: false,
        error: {
          code: "STRIPE_STARTER_PRICE_ID_MISSING",
          message: "STRIPE_STARTER_PRICE_IDが未設定です。",
        },
      },
      { status: 500 },
    );
  }

  try {
    const baseUrl = getPublicBaseUrlFromRequest(request, { strict: true });
    const customerId = await getOrCreateStripeCustomerId({ workspaceId });

    // Stripe公式SDKで直接 checkout session を作成
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${baseUrl}/?checkout=success`,
      cancel_url: `${baseUrl}/?checkout=cancel`,

      // ✅ metadata.workspace_id を session と subscription_data の両方に
      metadata: {
        workspace_id: String(workspaceId),
      },
      subscription_data: {
        metadata: {
          workspace_id: String(workspaceId),
        },
      },
    });

    return Response.json({ success: true, url: session.url });
  } catch (e) {
    console.error("billing/checkout: failed to create checkout session", e);
    return Response.json(
      {
        success: false,
        error: {
          code: "CHECKOUT_CREATE_FAILED",
          message: e?.message || "Checkoutの作成に失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
