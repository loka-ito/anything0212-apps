import sql from "@/app/api/utils/sql";
import Stripe from "stripe";
import {
  computePurchasedPeriodForGrant,
  ensureWorkspaceCreditsFresh,
} from "@/app/api/utils/creditsPockets";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

function ok200(payload = {}) {
  return Response.json({ received: true, ...payload });
}

function parseWorkspaceId(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

async function ensureStripeWebhookEventsTable() {
  await sql(`
    CREATE TABLE IF NOT EXISTS stripe_webhook_events (
      event_id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'processing',
      processed_at TIMESTAMPTZ,
      last_error TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
}

async function beginWebhookEvent({ eventId, eventType }) {
  const eid = eventId ? String(eventId) : "";
  if (!eid) return { alreadyProcessed: false };

  const rows = await sql(
    `INSERT INTO stripe_webhook_events (
       event_id,
       event_type,
       status,
       updated_at
     ) VALUES ($1, $2, 'processing', now())
     ON CONFLICT (event_id)
     DO UPDATE SET
       event_type = EXCLUDED.event_type,
       status = CASE
         WHEN stripe_webhook_events.status = 'processed'
           THEN stripe_webhook_events.status
         ELSE 'processing'
       END,
       last_error = CASE
         WHEN stripe_webhook_events.status = 'processed'
           THEN stripe_webhook_events.last_error
         ELSE NULL
       END,
       updated_at = now()
     RETURNING status`,
    [eid, String(eventType || "unknown")],
  );

  const status = rows?.[0]?.status ? String(rows[0].status) : "processing";
  return { alreadyProcessed: status === "processed" };
}

async function markWebhookEventProcessed(eventId) {
  const eid = eventId ? String(eventId) : "";
  if (!eid) return;

  await sql(
    `UPDATE stripe_webhook_events
     SET status = 'processed',
         processed_at = now(),
         last_error = NULL,
         updated_at = now()
     WHERE event_id = $1`,
    [eid],
  );
}

async function markWebhookEventFailed(eventId, error) {
  const eid = eventId ? String(eventId) : "";
  if (!eid) return;
  const message =
    error?.message && typeof error.message === "string"
      ? error.message.slice(0, 2000)
      : String(error || "unknown error").slice(0, 2000);

  await sql(
    `UPDATE stripe_webhook_events
     SET status = 'failed',
         last_error = $2,
         updated_at = now()
     WHERE event_id = $1`,
    [eid, message],
  );
}

async function resolveWorkspaceIdFromCustomerId(customerId) {
  const cid = customerId ? String(customerId) : "";
  if (!cid) return null;

  const rows = await sql(
    `SELECT workspace_id
     FROM workspace_subscriptions
     WHERE stripe_customer_id = $1
     LIMIT 1`,
    [cid],
  );

  const wid =
    rows?.[0]?.workspace_id != null ? Number(rows[0].workspace_id) : 0;
  return Number.isFinite(wid) && wid > 0 ? wid : null;
}

async function resolveWorkspaceIdFromSubscription(subscription) {
  // 1) metadata.workspace_id
  const meta = subscription?.metadata?.workspace_id;
  const fromMeta = parseWorkspaceId(meta);
  if (fromMeta) return fromMeta;

  // 2) fallback: customer -> workspace_subscriptions lookup
  const customerId = subscription?.customer || null;
  const fromCustomer = await resolveWorkspaceIdFromCustomerId(customerId);
  if (fromCustomer) return fromCustomer;

  return null;
}

async function safeUpsertWorkspaceSubscription({
  workspaceId,
  stripeCustomerId,
  stripeSubscriptionId,
  status,
  currentPeriodStart,
  currentPeriodEnd,
  cancelAtPeriodEnd,
}) {
  const wid = Number(workspaceId);
  if (!Number.isFinite(wid) || wid <= 0) {
    console.error("stripe/webhook: invalid workspaceId for upsert", {
      workspaceId,
    });
    return;
  }

  try {
    await sql(
      `INSERT INTO workspace_subscriptions (
         workspace_id,
         stripe_customer_id,
         stripe_subscription_id,
         status,
         current_period_start,
         current_period_end,
         cancel_at_period_end,
         updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,now())
       ON CONFLICT (workspace_id)
       DO UPDATE SET
         stripe_customer_id = EXCLUDED.stripe_customer_id,
         stripe_subscription_id = EXCLUDED.stripe_subscription_id,
         status = EXCLUDED.status,
         current_period_start = EXCLUDED.current_period_start,
         current_period_end = EXCLUDED.current_period_end,
         cancel_at_period_end = EXCLUDED.cancel_at_period_end,
         updated_at = now()`,
      [
        wid,
        stripeCustomerId ? String(stripeCustomerId) : null,
        stripeSubscriptionId ? String(stripeSubscriptionId) : null,
        status ? String(status) : null,
        currentPeriodStart || null,
        currentPeriodEnd || null,
        !!cancelAtPeriodEnd,
      ],
    );
  } catch (e) {
    // ✅ subscription_id unique violation = "同一workspaceに複数subscription" 等の異常扱い
    // → ログだけ出して、webhookは200で返す（再送ループ回避）
    console.error("stripe/webhook: upsert failed", {
      message: e?.message || String(e),
      code: e?.code || null,
      constraint: e?.constraint || null,
      workspaceId: wid,
      stripeCustomerId,
      stripeSubscriptionId,
      status,
    });
    throw e;
  }
}

// ------------------------------
// Credits purchase (top-up) support
// ------------------------------

function isProductionEnv() {
  const envA = process.env.NODE_ENV ? String(process.env.NODE_ENV) : "";
  const envB = process.env.ENV ? String(process.env.ENV) : "";
  return (
    envA.toLowerCase() === "production" || envB.toLowerCase() === "production"
  );
}

async function getPurchaseCreditsRateId() {
  const rows = await sql(
    `SELECT id
     FROM credit_rates
     WHERE platform = 'purchase'
       AND unit = 'credits'
       AND effective_from <= now()
       AND (effective_to IS NULL OR effective_to > now())
     ORDER BY effective_from DESC
     LIMIT 1`,
  );

  const id = rows?.[0]?.id != null ? Number(rows[0].id) : null;
  if (!id || !Number.isFinite(id)) {
    throw new Error("credit_rates(purchase/credits) not found");
  }
  return id;
}

async function resolveCreditsAmountFromPriceId(priceId) {
  const pid = priceId ? String(priceId) : "";
  if (!pid) return null;

  const rows = await sql(
    `SELECT credits_amount
     FROM stripe_credit_prices
     WHERE stripe_price_id = $1
       AND is_active = true
     LIMIT 1`,
    [pid],
  );

  const amt = rows?.[0]?.credits_amount;
  const n = amt != null ? Number(amt) : null;
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function listCheckoutSessionLineItems(sessionId) {
  const sid = sessionId ? String(sessionId) : "";
  if (!sid) return [];

  // checkout.session.completed payload may not include line_items; fetch explicitly.
  const list = await stripe.checkout.sessions.listLineItems(sid, { limit: 10 });
  return Array.isArray(list?.data) ? list.data : [];
}

function extractPriceIdFromLineItem(item) {
  if (!item) return null;
  const price = item.price;
  if (!price) return null;
  if (typeof price === "string") return price;
  if (price?.id) return String(price.id);
  return null;
}

async function recordCreditsPurchaseFromCheckoutSession(session) {
  const sessionId = session?.id ? String(session.id) : null;
  const paymentIntentId = session?.payment_intent
    ? String(session.payment_intent)
    : null;
  const customerId = session?.customer ? String(session.customer) : null;

  const workspaceId = parseWorkspaceId(session?.metadata?.workspace_id);
  if (!workspaceId) {
    console.error("stripe/webhook: credits purchase missing workspace_id", {
      sessionId,
      paymentIntentId,
    });
    throw new Error("credits purchase missing workspace_id");
  }

  if (!sessionId && !paymentIntentId) {
    console.error(
      "stripe/webhook: credits purchase missing both session.id and payment_intent",
      { workspaceId },
    );
    throw new Error("credits purchase missing both session.id and payment_intent");
  }

  let lineItems = [];
  try {
    lineItems = await listCheckoutSessionLineItems(sessionId);
  } catch (e) {
    console.error("stripe/webhook: failed to listLineItems", {
      message: e?.message || String(e),
      workspaceId,
      sessionId,
    });
    throw e;
  }

  const first = lineItems?.[0] || null;
  const quantity = first?.quantity != null ? Number(first.quantity) : 1;
  const safeQty = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;

  const priceIdFromLineItems = extractPriceIdFromLineItem(first);
  const priceIdFromMeta = session?.metadata?.price_id
    ? String(session.metadata.price_id)
    : null;
  const priceId = priceIdFromLineItems || priceIdFromMeta;

  const mappedCreditsPerUnit = await resolveCreditsAmountFromPriceId(priceId);

  // Optional fallback (non-production only): allow metadata.credits_amount
  const metaCreditsRaw = session?.metadata?.credits_amount;
  const metaCredits = metaCreditsRaw != null ? Number(metaCreditsRaw) : null;
  const canFallbackToMetadata =
    !isProductionEnv() && Number.isFinite(metaCredits) && metaCredits > 0;

  const creditsPerUnit =
    mappedCreditsPerUnit || (canFallbackToMetadata ? metaCredits : null);

  if (!creditsPerUnit) {
    console.error(
      "stripe/webhook: credits amount unresolved (no price mapping)",
      {
        workspaceId,
        sessionId,
        paymentIntentId,
        priceId,
        priceIdFromLineItems,
        priceIdFromMeta,
        isProduction: isProductionEnv(),
      },
    );
    throw new Error("credits amount unresolved (no price mapping)");
  }

  const credits = Number(creditsPerUnit) * safeQty;
  if (!Number.isFinite(credits) || credits <= 0) {
    console.error("stripe/webhook: invalid computed credits", {
      workspaceId,
      creditsPerUnit,
      quantity: safeQty,
      credits,
    });
    throw new Error("invalid computed credits");
  }

  let rateId;
  try {
    rateId = await getPurchaseCreditsRateId();
  } catch (e) {
    console.error("stripe/webhook: purchase rate missing", {
      message: e?.message || String(e),
      workspaceId,
    });
    throw e;
  }

  // Purchased credits are valid for 3 months from purchase time.
  // Prefer Stripe's created timestamp if available.
  const purchasedAt = session?.created
    ? new Date(Number(session.created) * 1000)
    : new Date();
  const { periodStart, periodEnd } = computePurchasedPeriodForGrant({
    startAt: purchasedAt,
    monthsValid: 3,
  });

  const at = new Date().toISOString();
  const meta = {
    at,
    pocket: "purchased",
    period_start: periodStart ? periodStart.toISOString() : null,
    period_end: periodEnd ? periodEnd.toISOString() : null,
    stripe_checkout_session_id: sessionId,
    stripe_payment_intent_id: paymentIntentId,
    stripe_customer_id: customerId,
    stripe_price_id: priceId,
    quantity: safeQty,
    credits_per_unit: creditsPerUnit,
    credits_total: credits,
    line_items_count: Array.isArray(lineItems) ? lineItems.length : 0,
    warning: mappedCreditsPerUnit ? null : "metadata_credits_amount_fallback",
  };

  try {
    if (sessionId) {
      await sql(
        `INSERT INTO credit_events (
           workspace_id,
           event_type,
           quantity,
           rate_id,
           credits,
           meta,
           source,
           reason,
           stripe_checkout_session_id,
           stripe_payment_intent_id,
           pocket,
           period_start,
           period_end,
           idempotency_key
         ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (workspace_id, stripe_checkout_session_id) DO NOTHING`,
        [
          workspaceId,
          "credits_purchased",
          credits,
          rateId,
          credits,
          JSON.stringify(meta),
          "stripe_webhook",
          null,
          sessionId,
          paymentIntentId,
          "purchased",
          periodStart,
          periodEnd,
          `purchase:${workspaceId}:${sessionId}`,
        ],
      );
    } else {
      await sql(
        `INSERT INTO credit_events (
           workspace_id,
           event_type,
           quantity,
           rate_id,
           credits,
           meta,
           source,
           reason,
           stripe_checkout_session_id,
           stripe_payment_intent_id,
           pocket,
           period_start,
           period_end,
           idempotency_key
         ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (workspace_id, stripe_payment_intent_id) DO NOTHING`,
        [
          workspaceId,
          "credits_purchased",
          credits,
          rateId,
          credits,
          JSON.stringify(meta),
          "stripe_webhook",
          null,
          null,
          paymentIntentId,
          "purchased",
          periodStart,
          periodEnd,
          paymentIntentId ? `purchase:${workspaceId}:${paymentIntentId}` : null,
        ],
      );
    }
  } catch (e) {
    console.error("stripe/webhook: failed to insert credits_purchased", {
      message: e?.message || String(e),
      code: e?.code || null,
      constraint: e?.constraint || null,
      workspaceId,
      sessionId,
      paymentIntentId,
    });
    throw e;
  }

  // Best-effort: refresh cache (safe + idempotent)
  try {
    await ensureWorkspaceCreditsFresh({ workspaceId });
  } catch (e) {
    console.error(
      "stripe/webhook: ensureWorkspaceCreditsFresh after purchase failed",
      e,
    );
  }
}

async function handleCheckoutSessionCompleted(session) {
  const workspaceId = parseWorkspaceId(session?.metadata?.workspace_id);
  if (!workspaceId) {
    console.error(
      "stripe/webhook: checkout.session.completed missing workspace_id",
      {
        id: session?.id || null,
        customer: session?.customer || null,
        subscription: session?.subscription || null,
      },
    );
    throw new Error("checkout.session.completed missing workspace_id");
  }

  const customerId = session?.customer ? String(session.customer) : null;
  const subscriptionId = session?.subscription
    ? String(session.subscription)
    : null;

  if (!customerId) {
    console.error(
      "stripe/webhook: checkout.session.completed missing customer",
      {
        workspaceId,
        sessionId: session?.id || null,
      },
    );
    throw new Error("checkout.session.completed missing customer");
  }

  const mode = session?.mode ? String(session.mode) : null;

  // One-time payment: treat as credits top-up (only if price_id is mapped or non-prod metadata fallback is allowed)
  if (mode === "payment") {
    await recordCreditsPurchaseFromCheckoutSession(session);
    return;
  }

  // status is intentionally 'incomplete' until subscription.created/updated arrives.
  await safeUpsertWorkspaceSubscription({
    workspaceId,
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscriptionId,
    status: "incomplete",
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
  });
}

async function handleSubscriptionUpsert(subscription) {
  const workspaceId = await resolveWorkspaceIdFromSubscription(subscription);
  if (!workspaceId) {
    console.error(
      "stripe/webhook: subscription event workspace_id unresolved",
      {
        subscriptionId: subscription?.id || null,
        customer: subscription?.customer || null,
        hasMetadata: Boolean(subscription?.metadata),
      },
    );
    throw new Error("subscription event workspace_id unresolved");
  }

  const customerId = subscription?.customer
    ? String(subscription.customer)
    : null;
  const subscriptionId = subscription?.id ? String(subscription.id) : null;
  const status = subscription?.status ? String(subscription.status) : null;

  const currentPeriodStart = subscription?.current_period_start
    ? new Date(Number(subscription.current_period_start) * 1000)
    : null;
  const currentPeriodEnd = subscription?.current_period_end
    ? new Date(Number(subscription.current_period_end) * 1000)
    : null;

  const cancelAtPeriodEnd = !!subscription?.cancel_at_period_end;

  await safeUpsertWorkspaceSubscription({
    workspaceId,
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscriptionId,
    status,
    currentPeriodStart,
    currentPeriodEnd,
    cancelAtPeriodEnd,
  });

  // Best-effort: refresh credits state (trial grant / monthly grant / expirations / forfeits)
  try {
    await ensureWorkspaceCreditsFresh({ workspaceId });
  } catch (e) {
    console.error(
      "stripe/webhook: ensureWorkspaceCreditsFresh after subscription upsert failed",
      e,
    );
  }
}

async function handleSubscriptionDeleted(subscription) {
  const workspaceId = await resolveWorkspaceIdFromSubscription(subscription);
  if (!workspaceId) {
    console.error(
      "stripe/webhook: subscription.deleted workspace_id unresolved",
      {
        subscriptionId: subscription?.id || null,
        customer: subscription?.customer || null,
        hasMetadata: Boolean(subscription?.metadata),
      },
    );
    throw new Error("subscription.deleted workspace_id unresolved");
  }

  // Keep ids, only mark status
  try {
    await sql(
      `UPDATE workspace_subscriptions
       SET status = 'canceled',
           cancel_at_period_end = false,
           updated_at = now()
       WHERE workspace_id = $1`,
      [Number(workspaceId)],
    );
  } catch (e) {
    console.error("stripe/webhook: failed to mark canceled", e);
    throw e;
  }

  // Best-effort: refresh credits state (forfeit happens at current_period_end; cron will also catch)
  try {
    await ensureWorkspaceCreditsFresh({ workspaceId });
  } catch (e) {
    console.error(
      "stripe/webhook: ensureWorkspaceCreditsFresh after subscription deleted failed",
      e,
    );
  }
}

export async function POST(request) {
  const sig = request.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    console.error("stripe/webhook: STRIPE_WEBHOOK_SECRET is missing");
    return Response.json(
      { error: "Webhook secret is not configured" },
      { status: 500 },
    );
  }

  let event;
  try {
    const rawBody = await request.text();
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch (e) {
    console.error("stripe/webhook: signature verification failed", e);
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }

  const type = event?.type ? String(event.type) : "";
  const eventId = event?.id ? String(event.id) : null;

  try {
    await ensureStripeWebhookEventsTable();
    const tracking = await beginWebhookEvent({ eventId, eventType: type });
    if (tracking.alreadyProcessed) {
      return ok200({ duplicate: true, eventId });
    }
  } catch (e) {
    console.error("stripe/webhook: failed to initialize idempotency tracking", e);
    return Response.json({ error: "Webhook tracking failed" }, { status: 500 });
  }

  try {
    if (type === "checkout.session.completed") {
      await handleCheckoutSessionCompleted(event.data.object);
    } else if (
      type === "customer.subscription.created" ||
      type === "customer.subscription.updated"
    ) {
      await handleSubscriptionUpsert(event.data.object);
    } else if (type === "customer.subscription.deleted") {
      await handleSubscriptionDeleted(event.data.object);
    } else {
      try {
        console.log("stripe/webhook: ignored event", { type });
      } catch {
        // ignore
      }
    }

    await markWebhookEventProcessed(eventId);
  } catch (e) {
    console.error("stripe/webhook: handler failed", e);
    try {
      await markWebhookEventFailed(eventId, e);
    } catch (trackErr) {
      console.error("stripe/webhook: failed to record event error", trackErr);
    }
    return Response.json({ error: "Webhook handler failed" }, { status: 500 });
  }

  return ok200();
}
