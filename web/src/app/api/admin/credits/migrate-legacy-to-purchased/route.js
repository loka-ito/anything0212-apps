import sql from "@/app/api/utils/sql";
import { requireAdmin } from "@/app/api/utils/adminGuard";
import {
  computePurchasedPeriodForGrant,
  rebuildWorkspaceCreditBalances,
} from "@/app/api/utils/creditsPockets";

async function getSystemRateId() {
  const rows = await sql(
    `SELECT id
     FROM credit_rates
     WHERE platform = 'system'
       AND unit = 'credits'
       AND effective_from <= now()
       AND (effective_to IS NULL OR effective_to > now())
     ORDER BY effective_from DESC
     LIMIT 1`,
  );

  const id = rows?.[0]?.id != null ? Number(rows[0].id) : null;
  if (!id || !Number.isFinite(id)) {
    throw new Error("credit_rates(system/credits) not found");
  }
  return id;
}

function normalizeWorkspaceId(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

/**
 * POST /api/admin/credits/migrate-legacy-to-purchased
 * Body:
 *  - workspaceId?: number (optional; if omitted, migrates all workspaces)
 *  - dryRun?: boolean
 *
 * Migration policy (net 0):
 *  - legacy: -total
 *  - purchased: +total (valid for 3 months)
 *
 * IMPORTANT:
 *  - We DO NOT delete or rewrite existing credit_events.
 *  - Idempotency is guaranteed via credit_events.idempotency_key unique index.
 */
export async function POST(request) {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  let body;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const dryRun = !!body?.dryRun;
  const workspaceId =
    body?.workspaceId != null ? normalizeWorkspaceId(body.workspaceId) : null;

  const targets = [];
  if (workspaceId) {
    targets.push(workspaceId);
  } else {
    const rows = await sql(`SELECT id FROM workspaces ORDER BY id ASC`);
    for (const r of rows || []) {
      const id = r?.id != null ? Number(r.id) : null;
      if (id && Number.isFinite(id)) targets.push(id);
    }
  }

  const rateId = await getSystemRateId();
  const actorUserId = String(admin.userId);
  const at = new Date().toISOString();

  const results = [];

  for (const wid of targets) {
    // Safety: if pocket system is already in use, do not attempt migration automatically.
    const pocketed = await sql(
      `SELECT COUNT(*)::bigint AS cnt
       FROM credit_events
       WHERE workspace_id = $1
         AND pocket IN ('monthly','purchased')`,
      [wid],
    );

    const pocketCnt = Number(pocketed?.[0]?.cnt || 0);
    if (pocketCnt > 0) {
      results.push({
        workspaceId: wid,
        ok: false,
        skipped: true,
        reason: "POCKET_EVENTS_ALREADY_EXIST",
      });
      continue;
    }

    const sumRows = await sql(
      `SELECT COALESCE(SUM(credits), 0)::numeric(18,6) AS total
       FROM credit_events
       WHERE workspace_id = $1`,
      [wid],
    );

    const total = sumRows?.[0]?.total != null ? Number(sumRows[0].total) : 0;

    if (!Number.isFinite(total) || total <= 0) {
      results.push({
        workspaceId: wid,
        ok: true,
        skipped: true,
        reason: "NO_POSITIVE_BALANCE_TO_MIGRATE",
        total,
      });
      continue;
    }

    const { periodStart, periodEnd } = computePurchasedPeriodForGrant({
      startAt: new Date(),
      monthsValid: 3, // ✅ agreed: 3 months
    });

    const outKey = `migration:${wid}:legacy_out:v1`;
    const inKey = `migration:${wid}:purchased_in:v1`;

    const metaCommon = {
      migration: "legacy_to_purchased",
      migration_version: "v1",
      at,
      actorUserId,
      total,
    };

    const legacyMeta = {
      ...metaCommon,
      pocket: "legacy",
      transferred_to: "purchased",
    };

    const purchasedMeta = {
      ...metaCommon,
      pocket: "purchased",
      transferred_from: "legacy",
      period_start: periodStart.toISOString(),
      period_end: periodEnd.toISOString(),
    };

    if (dryRun) {
      results.push({
        workspaceId: wid,
        ok: true,
        dryRun: true,
        total,
        events: [
          { credits: -total, pocket: "legacy", idempotency_key: outKey },
          {
            credits: total,
            pocket: "purchased",
            idempotency_key: inKey,
            period_start: periodStart.toISOString(),
            period_end: periodEnd.toISOString(),
          },
        ],
      });
      continue;
    }

    await sql.transaction((txn) => [
      txn(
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
           period_end,
           idempotency_key
         ) VALUES ($1,$2,$3,0,$4,$5,$6::jsonb,NULL,'system',$7,$8,NULL,NULL,$9)
         ON CONFLICT (workspace_id, idempotency_key) DO NOTHING`,
        [
          wid,
          actorUserId,
          "migration_legacy_to_purchased",
          rateId,
          -total,
          JSON.stringify(legacyMeta),
          "migration legacy out",
          "legacy",
          outKey,
        ],
      ),
      txn(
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
           period_end,
           idempotency_key
         ) VALUES ($1,$2,$3,0,$4,$5,$6::jsonb,NULL,'system',$7,$8,$9,$10,$11)
         ON CONFLICT (workspace_id, idempotency_key) DO NOTHING`,
        [
          wid,
          actorUserId,
          "migration_legacy_to_purchased",
          rateId,
          total,
          JSON.stringify(purchasedMeta),
          "migration purchased in",
          "purchased",
          periodStart,
          periodEnd,
          inKey,
        ],
      ),
    ]);

    await rebuildWorkspaceCreditBalances({ workspaceId: wid });

    results.push({
      workspaceId: wid,
      ok: true,
      migrated: true,
      total,
      purchasedValidUntil: periodEnd.toISOString(),
    });
  }

  return Response.json({
    success: true,
    data: {
      dryRun,
      count: results.length,
      results,
    },
  });
}
