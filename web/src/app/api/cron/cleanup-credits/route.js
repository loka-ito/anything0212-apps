import sql from "@/app/api/utils/sql";
import { ensureWorkspaceCreditsFresh } from "@/app/api/utils/creditsPockets";

function jsonError(status, message) {
  return Response.json(
    { success: false, error: { message: String(message || "") } },
    { status },
  );
}

function isAuthorized(request) {
  // NOTE:
  // - Anything projects don't have a built-in cron secret.
  // - We reuse APIFY_WEBHOOK_SECRET as a server-only bearer token for now.
  //   If you prefer a dedicated secret, we can swap this later.
  const token = process.env.APIFY_WEBHOOK_SECRET
    ? String(process.env.APIFY_WEBHOOK_SECRET)
    : null;

  if (!token) {
    return { ok: false, reason: "APIFY_WEBHOOK_SECRET is missing" };
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    return { ok: false, reason: "Missing Authorization header" };
  }

  if (authHeader !== `Bearer ${token}`) {
    return { ok: false, reason: "Invalid token" };
  }

  return { ok: true };
}

export async function GET(request) {
  const auth = isAuthorized(request);
  if (!auth.ok) {
    return jsonError(401, auth.reason);
  }

  // Workspaces that need cleanup. We keep it broad and rely on idempotency keys inside
  // ensureWorkspaceCreditsFresh() to prevent any event duplication.
  const candidates = await sql(
    `WITH expired_period AS (
       SELECT ws.workspace_id
       FROM workspace_subscriptions ws
       WHERE ws.current_period_end IS NOT NULL
         AND ws.current_period_end < now()
     ),
     active_with_trial AS (
       SELECT DISTINCT ws.workspace_id
       FROM workspace_subscriptions ws
       JOIN workspace_credit_balances b
         ON b.workspace_id = ws.workspace_id
       WHERE ws.status = 'active'
         AND b.pocket = 'trial'
         AND b.credits > 0
     )
     SELECT DISTINCT workspace_id
     FROM (
       SELECT workspace_id FROM expired_period
       UNION ALL
       SELECT workspace_id FROM active_with_trial
     ) t
     ORDER BY workspace_id ASC`,
    [],
  );

  const workspaces = (candidates || [])
    .map((r) => (r?.workspace_id != null ? Number(r.workspace_id) : null))
    .filter((n) => Number.isFinite(n) && n > 0);

  const processed = [];
  const failed = [];

  for (const workspaceId of workspaces) {
    try {
      await ensureWorkspaceCreditsFresh({ workspaceId });
      processed.push(workspaceId);
    } catch (e) {
      console.error(
        "cron/cleanup-credits: ensureWorkspaceCreditsFresh failed",
        {
          workspaceId,
          message: e?.message || String(e),
        },
      );
      failed.push({ workspaceId, message: e?.message || String(e) });
    }
  }

  return Response.json({
    success: true,
    data: {
      checked: workspaces.length,
      processed,
      failed,
      at: new Date().toISOString(),
    },
  });
}
