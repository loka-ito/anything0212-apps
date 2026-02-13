import sql from "@/app/api/utils/sql";
import { PRICING_VERSION } from "@/app/api/history/billing/constants";
import { executeBilling } from "@/app/api/history/billing/billingOrchestrator";
import { releaseRunReservation } from "@/app/api/history/billing/runReservation";
import { maybeSendRunCompletionNotification } from "@/app/api/utils/runCompletionNotifications";

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function normalizeCronSecret(v) {
  return String(v || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r?\n/g, "")
    .trim()
    .replace(/^['"]+|['"]+$/g, "");
}

// Replace readBearerToken with a dev-friendly cron auth reader
function readCronSecret(request) {
  const x = normalizeCronSecret(request.headers.get("x-cron-secret"));
  if (x) return x;

  const h = request.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m && m[1] ? normalizeCronSecret(m[1]) : null;
}

async function notifyRunCompletionBestEffort({ runId, workspaceId }) {
  try {
    await maybeSendRunCompletionNotification({ runId, workspaceId });
  } catch (e) {
    console.error("finalize-manual-register: completion notification failed", {
      runId,
      workspaceId,
      message: e?.message || String(e),
    });
  }
}

export async function GET() {
  return Response.json({ success: true, ok: true });
}

// POST /api/cron/finalize-manual-register
// Body: { runId }
// - x-cron-secret (preferred) / Authorization: Bearer (back-compat)
// - NOTE: do NOT use sql.transaction(async (txn)=>...) because this project’s Neon transaction helper expects an array of queries.
// - billableCount is derived from run_creators
// - billableCount==0 => failed (no billing)
// - billableCount>0 => reuse the exact same billing entrypoint as source execution (executeBilling)
// - then idempotently ensure status='saved' only when pricing_version === PRICING_VERSION and status <> 'failed'
async function handleFinalizeManualRegister({
  request,
  skipAuth = false,
  bodyOverride = null,
}) {
  if (!skipAuth) {
    const expected = normalizeCronSecret(process.env.CRON_SECRET);
    if (!expected) {
      return Response.json(
        { error: "CRON_SECRET is not set" },
        { status: 500 }
      );
    }

    const provided = readCronSecret(request);
    if (!provided || provided !== expected) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  let body = bodyOverride;
  if (body == null) {
    try {
      body = await request.json();
    } catch {
      body = null;
    }
  }

  const runId = Math.floor(Number(body?.runId));
  if (!Number.isFinite(runId) || runId <= 0) {
    return Response.json({ error: "runId is required" }, { status: 400 });
  }

  const noBillableMessage = "no_billable_creators";

  // ✅ NEW: always emit a start/end log for status transitions (runId単位で追える)
  let startStatus = null;
  let startSearchType = null;
  let startWorkspaceId = null;
  let finalStatusForLog = null;
  let finalReasonForLog = null;

  try {
    // 1) Determine workspaceId + billableCount (no FOR UPDATE, no transaction)
    const runRows = await sql(
      `SELECT id, workspace_id, status, search_type, pricing_version, job_payload
       FROM search_runs
       WHERE id = $1
       LIMIT 1`,
      [runId]
    );

    const run = runRows?.[0] || null;
    if (!run) {
      return Response.json({ error: "run not found" }, { status: 404 });
    }

    const workspaceId = Number(run.workspace_id);
    if (!Number.isFinite(workspaceId) || workspaceId <= 0) {
      return Response.json({ error: "invalid workspace_id" }, { status: 500 });
    }

    startStatus = safeString(run?.status);
    startSearchType = safeString(run?.search_type);
    startWorkspaceId = workspaceId;

    console.info("[finalize-manual-register] status transition", {
      runId,
      workspaceId,
      searchType: startSearchType,
      beforeStatus: startStatus,
      stage: "before",
    });

    // ✅ NEW: manual_register は platform によって課金レートが変わるので、run.job_payload から推定する
    const platformFromPayload =
      safeString(run?.job_payload?.manual?.platform) ||
      safeString(run?.job_payload?.platform) ||
      "instagram";
    const platformKey = String(platformFromPayload || "instagram")
      .toLowerCase()
      .trim();

    // ✅ NEW: billable は「取得成功(succeeded)した creator だけ」
    // かつ、まだ取得中(queued/fetching)が残っているなら finalize しない（課金もSAVEDもさせない）
    const statusRows = await sql(
      `SELECT
         SUM(CASE WHEN c.fetch_status = 'succeeded' THEN 1 ELSE 0 END)::int AS succeeded,
         SUM(CASE WHEN c.fetch_status IN ('queued','fetching') THEN 1 ELSE 0 END)::int AS pending,
         SUM(CASE WHEN c.fetch_status = 'failed' THEN 1 ELSE 0 END)::int AS failed
       FROM run_creators rc
       JOIN creators c
         ON c.workspace_id = rc.workspace_id
        AND c.id = rc.creator_id
       WHERE rc.run_id = $1
         AND rc.workspace_id = $2
         AND rc.creator_id IS NOT NULL`,
      [runId, workspaceId]
    );

    const succeededCount = Number(statusRows?.[0]?.succeeded || 0);
    const pendingCount = Number(statusRows?.[0]?.pending || 0);
    const failedCount = Number(statusRows?.[0]?.failed || 0);

    // ✅ まだ取得中が残っている => finalize しない（= 課金もSAVEDも無し）
    if (pendingCount > 0) {
      console.info("[finalize-manual-register] status transition", {
        runId,
        workspaceId,
        searchType: startSearchType,
        beforeStatus: startStatus,
        afterStatus: startStatus, // 状態は変えない
        reason: "CREATORS_STILL_PENDING",
        counts: {
          succeeded: succeededCount,
          pending: pendingCount,
          failed: failedCount,
        },
        stage: "after",
      });

      return Response.json({
        ok: true,
        runId,
        workspaceId,
        skipped: true,
        reason: "CREATORS_STILL_PENDING",
        counts: {
          succeeded: succeededCount,
          pending: pendingCount,
          failed: failedCount,
        },
      });
    }

    // finalize 時点の課金対象は succeeded のみ
    const billableCount = succeededCount;

    // ✅ 成功者が0人なら失敗扱い（課金しない）
    if (billableCount <= 0) {
      try {
        await releaseRunReservation({
          runId,
          workspaceId,
          billingScope: "creators",
          reason: "manual_no_billable",
        });
      } catch (releaseErr) {
        console.error(
          "finalize-manual-register: failed to release reservation on no-billable",
          releaseErr
        );
      }

      // Idempotent fail (do not overwrite saved/failed; do not overwrite already-billed runs)
      try {
        await sql(
          `UPDATE search_runs
           SET status = 'failed',
               error_message = $1,
               posts_billable_count = 0,
               creators_billable_count = 0,
               credits_consumed = 0,
               job_completed_at = COALESCE(job_completed_at, now()),
               job_updated_at = now()
           WHERE id = $2
             AND workspace_id = $3
             AND status <> 'saved'
             AND status <> 'failed'
             AND pricing_version IS NULL`,
          [noBillableMessage, runId, workspaceId]
        );
      } catch (e) {
        console.error(
          "finalize-manual-register: failed to mark no-billable run as failed",
          e
        );
      }

      const afterRows = await sql(
        `SELECT id, workspace_id, status, pricing_version, credits_consumed, billed_at, error_message
         FROM search_runs
         WHERE id = $1 AND workspace_id = $2
         LIMIT 1`,
        [runId, workspaceId]
      );

      const after = afterRows?.[0] || null;

      // ✅ NEW: end log (no-billable path)
      console.info("[finalize-manual-register] status transition", {
        runId,
        workspaceId,
        searchType: startSearchType,
        beforeStatus: startStatus,
        afterStatus: safeString(after?.status),
        reason: "NO_BILLABLE_CREATORS",
        stage: "after",
      });

      await notifyRunCompletionBestEffort({ runId, workspaceId });

      return Response.json({
        ok: true,
        runId,
        workspaceId,
        status: safeString(after?.status),
        pricingVersion: safeString(after?.pricing_version),
        creditsConsumed:
          after?.credits_consumed != null
            ? Number(after.credits_consumed)
            : null,
        billedAt: after?.billed_at || null,
        errorMessage: safeString(after?.error_message) || null,
      });
    }

    // ✅ Diagnostics: billing 直前ログ（runId 単位で追えるように）
    // - 既存ロジックは変えない（あくまで観測用）
    let subscriptionStatus = null;
    let subscriptionPeriodEnd = null;
    try {
      const subRows = await sql(
        `SELECT status, current_period_end
         FROM workspace_subscriptions
         WHERE workspace_id = $1
         LIMIT 1`,
        [workspaceId]
      );
      subscriptionStatus = subRows?.[0]?.status
        ? String(subRows[0].status)
        : null;
      subscriptionPeriodEnd = subRows?.[0]?.current_period_end || null;
    } catch (e) {
      console.error("finalize-manual-register: subscription lookup failed", e);
    }

    let creatorRate = null;
    let requiredCredits = null;
    try {
      const rateRows = await sql(
        `SELECT id, credits_per_unit
         FROM credit_rates
         WHERE platform = $1
           AND unit = 'creator'
           AND effective_from <= now()
           AND (effective_to IS NULL OR effective_to > now())
         ORDER BY effective_from DESC
         LIMIT 1`,
        [platformKey]
      );
      const row = rateRows?.[0] || null;
      creatorRate = row
        ? {
            id: row?.id != null ? Number(row.id) : null,
            credits_per_unit:
              row?.credits_per_unit != null
                ? Number(row.credits_per_unit)
                : null,
          }
        : null;
      if (creatorRate?.credits_per_unit != null) {
        requiredCredits = billableCount * Number(creatorRate.credits_per_unit);
      }
    } catch (e) {
      console.error("finalize-manual-register: credit_rates lookup failed", e);
    }

    console.info("[finalize-manual-register] billing preflight", {
      runId,
      workspaceId,
      searchType: safeString(run?.search_type),
      runStatus: safeString(run?.status),
      billableCount,
      creatorRate,
      requiredCredits,
      subscriptionStatus,
      subscriptionPeriodEnd,
    });

    // 2) Build creators array from run_creators JOIN creators
    //    Keep the shape stable and minimal (id + username + platform).
    // ✅ NEW: 課金に渡す creators は succeeded のみに絞る
    const creatorRows = await sql(
      `SELECT
         rc.creator_id AS creator_id,
         c.username AS username,
         COALESCE(c.platform, 'instagram') AS platform
       FROM run_creators rc
       JOIN creators c
         ON c.workspace_id = rc.workspace_id
        AND c.id = rc.creator_id
       WHERE rc.run_id = $1
         AND rc.workspace_id = $2
         AND rc.creator_id IS NOT NULL
         AND c.fetch_status = 'succeeded'`,
      [runId, workspaceId]
    );

    const creators = (creatorRows || []).map((r) => ({
      creatorId: r?.creator_id != null ? Number(r.creator_id) : null,
      username: safeString(r?.username),
      platform: safeString(r?.platform) || "instagram",
    }));

    // 3) Reuse the exact same billing entrypoint as source execution.
    //    (executeBilling manages its own transactional work and idempotency gate.)
    // ✅ NEW: make BALANCE_CACHE_MISSING converge to saved_with_warnings (not FAILED, not SAVING forever)
    try {
      await executeBilling({
        runId,
        workspaceId,
        platformKey: platformKey || "instagram",
        normalizedBillingScope: "creators",
        results: [],
        creators,
        hasCriticalWarnings: false,
      });
    } catch (e) {
      const errCode =
        e && typeof e === "object" && e.code ? String(e.code) : null;

      if (errCode === "BALANCE_CACHE_MISSING") {
        finalReasonForLog = "BALANCE_CACHE_MISSING";

        const msg =
          e?.message ||
          "残高キャッシュ(workspace_credit_balances)が存在しない/再構築できないため課金をスキップしました。";

        // ✅ ①推奨: saved_with_warnings で確定し、error_message に理由を残す（pricing_version は触らない＝後で再課金可能）
        await sql(
          `UPDATE search_runs
           SET status = 'saved_with_warnings',
               error_message = $1,
               job_completed_at = COALESCE(job_completed_at, now()),
               job_updated_at = now()
           WHERE id = $2
             AND workspace_id = $3
             AND status <> 'failed'`,
          [String(msg).slice(0, 4000), runId, workspaceId]
        );

        const finalRows = await sql(
          `SELECT id, workspace_id, status, pricing_version, credits_consumed, billed_at, error_message
           FROM search_runs
           WHERE id = $1 AND workspace_id = $2
           LIMIT 1`,
          [runId, workspaceId]
        );

        const finalRun = finalRows?.[0] || null;
        finalStatusForLog = safeString(finalRun?.status);

        console.info("[finalize-manual-register] status transition", {
          runId,
          workspaceId,
          searchType: startSearchType,
          beforeStatus: startStatus,
          afterStatus: finalStatusForLog,
          reason: finalReasonForLog,
          stage: "after",
        });

        await notifyRunCompletionBestEffort({ runId, workspaceId });

        return Response.json({
          ok: true,
          runId,
          workspaceId,
          status: finalStatusForLog,
          pricingVersion: safeString(finalRun?.pricing_version),
          creditsConsumed:
            finalRun?.credits_consumed != null
              ? Number(finalRun.credits_consumed)
              : null,
          billedAt: finalRun?.billed_at || null,
          errorMessage: safeString(finalRun?.error_message) || null,
        });
      }

      // ✅ Any other error: do not leave SAVING forever (best-effort FAILED)
      finalReasonForLog = errCode || "BILLING_ERROR";
      const msg = e?.message || "finalize failed";
      try {
        await sql(
          `UPDATE search_runs
           SET status = 'failed',
               error_message = $1,
               job_completed_at = COALESCE(job_completed_at, now()),
               job_updated_at = now()
           WHERE id = $2
             AND workspace_id = $3
             AND status <> 'saved'
             AND status <> 'saved_with_warnings'
             AND status <> 'failed'`,
          [String(msg).slice(0, 4000), runId, workspaceId]
        );
      } catch (statusErr) {
        console.error(
          "finalize-manual-register: failed to mark billing error as failed",
          statusErr
        );
      }

      throw e;
    }

    // ✅ NEW: persist "recent" aggregates for ORDER BY (manual_register)
    // - 対象: 今回 finalize している run に含まれる creatorIds のみ
    // - 上書きガード: recent_fetched_at IS NULL OR recent_fetched_at < runCreatedAt
    // - 比較時刻は search_runs.created_at を必ず使う（fallback禁止）
    const targetCreatorIds = Array.from(
      new Set(
        creators
          .map((c) => c?.creatorId)
          .filter((id) => Number.isFinite(id) && id > 0)
      )
    );

    if (targetCreatorIds.length > 0) {
      const runCreatedAtRows = await sql(
        `SELECT created_at
         FROM search_runs
         WHERE id = $1 AND workspace_id = $2
         LIMIT 1`,
        [runId, workspaceId]
      );

      const runCreatedAt = runCreatedAtRows?.[0]?.created_at || null;
      if (!runCreatedAt) {
        throw new Error("run.created_at not found");
      }

      // NOTE: recentAgg の計算式は /api/creators/stats/route.js の recentAgg を正とする
      await sql(
        `WITH ids AS (
           SELECT UNNEST($1::bigint[]) AS creator_id
         ),
         agg AS (
           SELECT
             rp.creator_id,
             COUNT(rp.id)::bigint AS post_count,
             AVG(rp.likes_count)::numeric(20,4) AS avg_likes,
             AVG(rp.comments_count)::numeric(20,4) AS avg_comments,
             AVG(
               CASE
                 WHEN rp.likes_count IS NULL AND rp.comments_count IS NULL AND rp.collect_count IS NULL THEN NULL
                 ELSE COALESCE(rp.likes_count, 0)::numeric
                    + COALESCE(rp.comments_count, 0)::numeric
                    + COALESCE(rp.collect_count, 0)::numeric
               END
             )::numeric(20,4) AS avg_eng,
             AVG(rp.play_count)::numeric(20,4) AS avg_views,
             MAX(rp.post_date) AS latest_posted_at
           FROM run_posts rp
           WHERE rp.run_id = $2
             AND rp.workspace_id = $4
             AND rp.creator_id = ANY($1::bigint[])
             AND rp.deleted_at IS NULL
             AND rp.media_status = 'kept'
             AND rp.platform IS NOT NULL
             AND rp.post_id IS NOT NULL
             AND rp.post_id <> ''
           GROUP BY rp.creator_id
         ),
         merged AS (
           SELECT
             ids.creator_id,
             COALESCE(agg.post_count, 0) AS post_count,
             agg.avg_likes,
             agg.avg_comments,
             agg.avg_eng,
             agg.avg_views,
             agg.latest_posted_at
           FROM ids
           LEFT JOIN agg ON agg.creator_id = ids.creator_id
         )
         UPDATE creators c
         SET
           recent_post_count = merged.post_count,
           avg_likes_recent = merged.avg_likes,
           avg_comments_recent = merged.avg_comments,
           avg_eng_recent = merged.avg_eng,
           eng_rate_recent = CASE
             WHEN c.followers_count IS NOT NULL
              AND c.followers_count > 0
              AND merged.avg_eng IS NOT NULL
             THEN merged.avg_eng / c.followers_count
             ELSE NULL
           END,
           avg_views_recent = merged.avg_views,
           latest_recent_posted_at = merged.latest_posted_at,
           recent_fetched_at = $3
         FROM merged
         WHERE c.id = merged.creator_id
           AND c.workspace_id = $4
           AND (c.recent_fetched_at IS NULL OR c.recent_fetched_at < $3)`,
        [targetCreatorIds, runId, runCreatedAt, workspaceId]
      );

      console.info("[finalize-manual-register] recent aggregates persisted", {
        runId,
        workspaceId,
        targetCreatorCount: targetCreatorIds.length,
        runCreatedAt,
      });
    }

    // 4) Ensure status='saved' idempotently.
    //    - do not overwrite failed
    //    - only mark saved when pricing_version matches the current PRICING_VERSION
    await sql(
      `UPDATE search_runs
       SET status = 'saved',
           job_completed_at = COALESCE(job_completed_at, now()),
           job_updated_at = now()
       WHERE id = $1
         AND workspace_id = $2
         AND status <> 'failed'
         AND pricing_version = $3`,
      [runId, workspaceId, PRICING_VERSION]
    );

    const finalRows = await sql(
      `SELECT
         id,
         workspace_id,
         status,
         search_type,
         billing_scope,
         creators_billable_count,
         posts_billable_count,
         pricing_version,
         credits_consumed,
         billed_at,
         error_message
       FROM search_runs
       WHERE id = $1 AND workspace_id = $2
       LIMIT 1`,
      [runId, workspaceId]
    );

    const finalRun = finalRows?.[0] || null;

    finalReasonForLog = finalReasonForLog || "OK";
    finalStatusForLog = safeString(finalRun?.status);

    console.info("[finalize-manual-register] status transition", {
      runId,
      workspaceId,
      searchType: startSearchType,
      beforeStatus: startStatus,
      afterStatus: finalStatusForLog,
      reason: finalReasonForLog,
      stage: "after",
    });

    await notifyRunCompletionBestEffort({ runId, workspaceId });

    return Response.json({
      ok: true,
      runId,
      workspaceId,
      status: safeString(finalRun?.status),
      searchType: safeString(finalRun?.search_type),
      billingScope: safeString(finalRun?.billing_scope),
      creatorsBillableCount:
        finalRun?.creators_billable_count != null
          ? Number(finalRun.creators_billable_count)
          : null,
      pricingVersion: safeString(finalRun?.pricing_version),
      creditsConsumed:
        finalRun?.credits_consumed != null
          ? Number(finalRun.credits_consumed)
          : null,
      billedAt: finalRun?.billed_at || null,
      errorMessage: safeString(finalRun?.error_message) || null,
    });
  } catch (e) {
    console.error("finalize-manual-register: failed", e);

    // ✅ Last-resort guard: never leave a run in an intermediate state due to an exception here.
    try {
      const wid = Number(startWorkspaceId);
      if (Number.isFinite(wid) && wid > 0) {
        try {
          await releaseRunReservation({
            runId,
            workspaceId: wid,
            billingScope: "creators",
            reason: "manual_finalize_exception",
          });
        } catch (releaseErr) {
          console.error(
            "finalize-manual-register: failed to release reservation on exception",
            releaseErr
          );
        }

        const msg = e?.message || "finalize failed";
        await sql(
          `UPDATE search_runs
           SET status = 'failed',
               error_message = $1,
               job_completed_at = COALESCE(job_completed_at, now()),
               job_updated_at = now()
           WHERE id = $2
             AND workspace_id = $3
             AND status <> 'saved'
             AND status <> 'saved_with_warnings'
             AND status <> 'failed'`,
          [String(msg).slice(0, 4000), runId, wid]
        );

        const finalRows = await sql(
          `SELECT status
           FROM search_runs
           WHERE id = $1 AND workspace_id = $2
           LIMIT 1`,
          [runId, wid]
        );
        finalStatusForLog = safeString(finalRows?.[0]?.status);

        await notifyRunCompletionBestEffort({ runId, workspaceId: wid });

        console.info("[finalize-manual-register] status transition", {
          runId,
          workspaceId: wid,
          searchType: startSearchType,
          beforeStatus: startStatus,
          afterStatus: finalStatusForLog,
          reason: finalReasonForLog || "EXCEPTION_GUARD",
          stage: "after",
        });
      }
    } catch (statusErr) {
      console.error(
        "finalize-manual-register: final status guard failed",
        statusErr
      );
    }

    return Response.json(
      {
        ok: false,
        error: "finalize failed",
        message: e?.message || "finalize failed",
      },
      { status: 500 }
    );
  }
}

export async function finalizeManualRegisterInternal({ request, runId }) {
  return handleFinalizeManualRegister({
    request,
    skipAuth: true,
    bodyOverride: { runId },
  });
}

export async function POST(request) {
  return handleFinalizeManualRegister({ request, skipAuth: false });
}
