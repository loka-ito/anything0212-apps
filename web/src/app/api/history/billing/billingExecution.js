import sql from "@/app/api/utils/sql";
import { rebuildWorkspaceCreditBalances } from "@/app/api/utils/creditsPockets";
import { PRICING_VERSION } from "./constants";

function safeParseJson(input) {
  if (!input) return null;
  if (typeof input === "object") return input;
  if (typeof input !== "string") return null;
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
}

function coerceIsoToDateOrNull(iso) {
  if (!iso || typeof iso !== "string") return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function extractDominantDeductionFields(metaLike) {
  const meta = metaLike && typeof metaLike === "object" ? metaLike : null;
  const deductions = Array.isArray(meta?.deducted_balances)
    ? meta.deducted_balances
    : [];

  const first =
    deductions?.[0] && typeof deductions[0] === "object" ? deductions[0] : null;

  const pocket = first?.pocket ? String(first.pocket) : null;
  const periodStart = coerceIsoToDateOrNull(first?.period_start);
  const periodEnd = coerceIsoToDateOrNull(first?.period_end);

  return {
    pocket,
    periodStart,
    periodEnd,
    // keep the original array for audit, but move away from `deducted_balances`
    // to avoid double-applying in rebuildWorkspaceCreditBalances.
    deductions,
  };
}

export async function executeBillingTransaction({
  runId,
  workspaceId,
  postsBillableCount,
  postRateId,
  postsCredits,
  postMeta,
  creatorsBillableCount,
  creatorRateId,
  creatorsCredits,
  creatorMeta,
  creditsConsumedAbs,
}) {
  const postMetaObj = safeParseJson(postMeta);
  const creatorMetaObj = safeParseJson(creatorMeta);

  const postDeduction = extractDominantDeductionFields(postMetaObj);
  const creatorDeduction = extractDominantDeductionFields(creatorMetaObj);

  // ✅ Keep meta.deducted_balances as-is (do not move/delete)
  const postMetaForInsert =
    typeof postMeta === "string" ? postMeta : JSON.stringify(postMetaObj || {});
  const creatorMetaForInsert =
    typeof creatorMeta === "string"
      ? creatorMeta
      : JSON.stringify(creatorMetaObj || {});

  // ✅ NEVER allow billed inserts with pocket=NULL when credits are non-zero.
  const postsCreditsNum = Number(postsCredits);
  const creatorsCreditsNum = Number(creatorsCredits);

  if (Number.isFinite(postsCreditsNum) && postsCreditsNum !== 0) {
    if (
      !postDeduction?.pocket ||
      !postDeduction?.periodStart ||
      !postDeduction?.periodEnd
    ) {
      const err = new Error(
        `BILLING_DEDUCTION_MISSING posts (runId=${runId}, workspaceId=${workspaceId}, credits=${postsCreditsNum})`,
      );
      err.code = "BILLING_DEDUCTION_MISSING";
      throw err;
    }
  }

  if (Number.isFinite(creatorsCreditsNum) && creatorsCreditsNum !== 0) {
    if (
      !creatorDeduction?.pocket ||
      !creatorDeduction?.periodStart ||
      !creatorDeduction?.periodEnd
    ) {
      const err = new Error(
        `BILLING_DEDUCTION_MISSING creators (runId=${runId}, workspaceId=${workspaceId}, credits=${creatorsCreditsNum})`,
      );
      err.code = "BILLING_DEDUCTION_MISSING";
      throw err;
    }
  }

  const billingSql = `
    WITH gate AS (
      SELECT id
      FROM search_runs
      WHERE id = $1
        AND workspace_id = $2
        AND (pricing_version IS NULL OR pricing_version = '')
      LIMIT 1
    ),
    ins_posts AS (
      INSERT INTO credit_events (
        workspace_id,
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
      )
      SELECT $2, 'search_run_posts_billed', $3, $4, $5, $6::jsonb, $1, 'system', NULL, $13::text, $14::timestamptz, $15::timestamptz
      WHERE EXISTS (SELECT 1 FROM gate)
        AND $5::numeric(18,6) <> 0
        AND $13::text IS NOT NULL
        AND $14::timestamptz IS NOT NULL
        AND $15::timestamptz IS NOT NULL
      ON CONFLICT (workspace_id, event_type, run_id) WHERE run_id IS NOT NULL DO NOTHING
      RETURNING 1
    ),
    ins_creators AS (
      INSERT INTO credit_events (
        workspace_id,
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
      )
      SELECT $2, 'search_run_creators_billed', $7, $8, $9, $10::jsonb, $1, 'system', NULL, $16::text, $17::timestamptz, $18::timestamptz
      WHERE EXISTS (SELECT 1 FROM gate)
        AND $9::numeric(18,6) <> 0
        AND $16::text IS NOT NULL
        AND $17::timestamptz IS NOT NULL
        AND $18::timestamptz IS NOT NULL
      ON CONFLICT (workspace_id, event_type, run_id) WHERE run_id IS NOT NULL DO NOTHING
      RETURNING 1
    ),
    upd AS (
      UPDATE search_runs
      SET posts_billable_count = $3,
          creators_billable_count = $7,
          credits_consumed = $11,
          pricing_version = $12,
          billed_at = COALESCE(billed_at, now()),
          job_updated_at = now()
      WHERE id = $1
        AND workspace_id = $2
        AND EXISTS (SELECT 1 FROM gate)
      RETURNING id
    )
    SELECT (SELECT COUNT(*)::int FROM upd) AS updated;
  `;

  const billingRows = await sql(billingSql, [
    runId,
    workspaceId,
    postsBillableCount,
    postRateId,
    postsCredits,
    postMetaForInsert,
    creatorsBillableCount,
    creatorRateId,
    creatorsCredits,
    creatorMetaForInsert,
    creditsConsumedAbs,
    PRICING_VERSION,
    postDeduction.pocket,
    postDeduction.periodStart,
    postDeduction.periodEnd,
    creatorDeduction.pocket,
    creatorDeduction.periodStart,
    creatorDeduction.periodEnd,
  ]);

  const didUpdate = Number(billingRows?.[0]?.updated || 0) > 0;

  if (didUpdate) {
    try {
      await rebuildWorkspaceCreditBalances({ workspaceId });
    } catch (e) {
      console.error(
        "billing_finalize: rebuildWorkspaceCreditBalances failed",
        e,
      );
    }
  }

  return didUpdate;
}
