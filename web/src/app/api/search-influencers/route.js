import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { requireActiveSubscription } from "@/app/api/utils/subscriptionGuard";
import { guardRunStart } from "@/app/api/utils/runGuard";
import { processSearchRunStartInternal } from "@/app/api/cron/process-search-run-start/route.js";
import {
  reserveRunCredits,
  releaseRunReservation,
} from "@/app/api/history/billing/runReservation";
import { getRunCompletionNotificationConfig } from "@/app/api/utils/runCompletionNotifications";
import { validateSearchRequest, validateApifyToken } from "./validation";
import {
  buildCandidates,
  getPublicBaseUrlFromRequest,
  notifyRunCompletionBestEffort,
} from "./startHelpers";

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

export async function POST(request) {
  let runId = null;
  let workspaceId = null;

  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    workspaceId = ctx.workspaceId;

    let runCompletionEmailEnabled = true;
    let runCompletionEmail = null;
    try {
      const notifyConfig = await getRunCompletionNotificationConfig({
        userId: ctx.userId,
      });
      runCompletionEmailEnabled =
        notifyConfig?.runCompletionEmailEnabled !== false;
      runCompletionEmail = notifyConfig?.email || null;
    } catch (notifyErr) {
      console.error(
        "search-influencers: failed to load notification settings",
        notifyErr,
      );
      runCompletionEmailEnabled = true;
      runCompletionEmail = null;
    }

    const sub = await requireActiveSubscription(workspaceId);
    if (!sub.ok) return sub.response;

    const body = await request.json();
    const {
      platform = "instagram",
      type,
      query,
      hashtagMode,
      saveToHistory = true,
    } = body;

    const validation = validateSearchRequest(body);
    if (!validation.valid) {
      return Response.json(
        {
          success: false,
          runId: null,
          saved: false,
          status: "failed",
          historyError: validation.error,
        },
        { status: validation.status },
      );
    }
    const { limitNum, platformKey, typeKey } = validation;
    const safePlatformKey = String(platformKey || "").trim().toLowerCase();
    const safeTypeKey = String(typeKey || "").trim().toLowerCase();

    // Defensive: never proceed with empty platform/type
    if (!safePlatformKey || !safeTypeKey) {
      return Response.json(
        {
          success: false,
          runId: null,
          saved: false,
          status: "failed",
          historyError:
            "検索条件の解釈に失敗しました。ページを再読み込みして再実行してください。",
        },
        { status: 400 },
      );
    }

    const tokenValidation = validateApifyToken();
    if (!tokenValidation.valid) {
      return Response.json(
        {
          success: false,
          runId: null,
          saved: false,
          status: "failed",
          historyError: tokenValidation.error,
        },
        { status: tokenValidation.status },
      );
    }

    const notificationRequestedAt = new Date().toISOString();

    const guard = await guardRunStart({
      workspaceId,
      platform: safePlatformKey,
      billingScope: "posts",
      estimatedCount: limitNum,
    });

    if (!guard.ok) {
      const blockedRows = await sql(
        `INSERT INTO search_runs (
          workspace_id, search_type, search_query, results, creators,
          created_at, status, block_reason, error_message,
          billing_scope, job_payload, job_started_at, job_updated_at
        )
        VALUES ($1, $2, $3, '[]'::jsonb, '[]'::jsonb, now(), 'blocked', $4, $5, 'posts', $6::jsonb, now(), now())
        RETURNING id`,
        [
          workspaceId,
          safeTypeKey,
          query,
          guard.blockReason || null,
          String(guard.message || "実行がブロックされました").slice(0, 4000),
          JSON.stringify({
            platform: safePlatformKey,
            type: safeTypeKey,
            query,
            limitNum,
            hashtagMode: hashtagMode || null,
            billingScope: "posts",
            blockReason: guard.blockReason || null,
            notifications: {
              runCompletionEmailEnabled,
              runCompletionEmail,
              requestedAt: notificationRequestedAt,
              sentAt: null,
            },
          }),
        ],
      );

      const blockedRunId = blockedRows?.[0]?.id || null;

      let httpStatus = 400;
      if (guard.blockReason === "another_run_is_running") {
        httpStatus = 409;
      } else if (guard.blockReason === "insufficient_credits") {
        httpStatus = 402;
      } else if (guard.blockReason === "no_active_plan") {
        httpStatus = 403;
      }

      return Response.json(
        {
          success: false,
          runId: blockedRunId,
          saved: false,
          status: "blocked",
          blockReason: guard.blockReason || null,
          historyError: guard.message || "実行がブロックされました",
        },
        { status: httpStatus },
      );
    }

    const createdAt = notificationRequestedAt;
    const candidates = buildCandidates({
      platform: safePlatformKey,
      type: safeTypeKey,
      query,
      limitNum,
      hashtagMode,
    });

    const webhookBaseUrl = getPublicBaseUrlFromRequest(request);

    const jobPayload = {
      platform: safePlatformKey,
      type: safeTypeKey,
      query,
      limitNum,
      hashtagMode: hashtagMode || null,
      createdAt,
      candidates,
      candidateIndex: 0,
      webhookBaseUrl: webhookBaseUrl || null,
      webhookTarget: null,
      start: {
        status: "queued",
        attempt: 0,
        queuedAt: createdAt,
      },
      billingScope: "posts",
      notifications: {
        runCompletionEmailEnabled,
        runCompletionEmail,
        requestedAt: createdAt,
        sentAt: null,
      },
    };

    const initialStatus = saveToHistory ? "queued" : "saved";

    const runRows = await sql(
      `INSERT INTO search_runs (
        workspace_id, search_type, search_query, results, creators,
        created_at, status, error_message, billing_scope,
        job_payload, job_started_at, job_updated_at
      )
      VALUES ($1, $2, $3, '[]'::jsonb, '[]'::jsonb, now(), $4, NULL, 'posts', $5::jsonb, now(), now())
      RETURNING id`,
      [
        workspaceId,
        safeTypeKey,
        query,
        initialStatus,
        JSON.stringify(jobPayload),
      ],
    );
    runId = runRows?.[0]?.id || null;

    if (!saveToHistory) {
      await sql(
        `UPDATE search_runs
         SET job_completed_at = now(),
             job_updated_at = now()
         WHERE id = $1 AND workspace_id = $2`,
        [runId, workspaceId],
      );

      return Response.json({
        success: true,
        runId,
        saved: true,
        status: "saved",
        historyError: null,
      });
    }

    try {
      await reserveRunCredits({
        runId,
        workspaceId,
        platformKey: safePlatformKey,
        billingScope: "posts",
        estimatedCount: limitNum,
      });
    } catch (e) {
      const errCode =
        e && typeof e === "object" && e.code ? String(e.code) : null;
      const message = e?.message || "クレジット予約に失敗しました。";
      const blockReason =
        errCode === "INSUFFICIENT_ALLOCATABLE_CREDITS"
          ? "insufficient_credits"
          : errCode === "NO_ACTIVE_PLAN" ||
              errCode === "SUBSCRIPTION_PERIOD_EXPIRED"
            ? "no_active_plan"
            : "reservation_failed";

      const nextStatus =
        blockReason === "reservation_failed" ? "failed" : "blocked";
      const httpStatus =
        blockReason === "insufficient_credits"
          ? 402
          : blockReason === "no_active_plan"
            ? 403
            : 500;

      try {
        await sql(
          `UPDATE search_runs
           SET status = $1,
               block_reason = $2,
               error_message = $3,
               job_completed_at = now(),
               job_updated_at = now()
           WHERE id = $4 AND workspace_id = $5`,
          [
            nextStatus,
            blockReason,
            String(message).slice(0, 4000),
            runId,
            workspaceId,
          ],
        );
      } catch (updateErr) {
        console.error("failed to mark run when reservation failed", updateErr);
      }
      await notifyRunCompletionBestEffort({ runId, workspaceId });

      return Response.json(
        {
          success: false,
          runId,
          saved: false,
          status: nextStatus,
          blockReason,
          historyError: message,
        },
        { status: httpStatus },
      );
    }

    let immediateStart = null;
    try {
      const startRes = await processSearchRunStartInternal({ request, runId });
      let startBody = null;
      try {
        startBody = await startRes.json();
      } catch {
        startBody = null;
      }

      immediateStart = {
        ok: Boolean(startRes?.ok),
        status: Number(startRes?.status || 0),
        body: startBody,
      };
    } catch (startErr) {
      console.error(
        "search-influencers: immediate process-search-run-start failed",
        startErr,
      );
      immediateStart = {
        ok: false,
        status: 0,
        body: { error: startErr?.message || "immediate_start_failed" },
      };
    }

    const immediateRunning =
      immediateStart?.ok &&
      safeString(immediateStart?.body?.status).toLowerCase() === "running";

    return Response.json({
      success: true,
      runId,
      saved: false,
      status: immediateRunning ? "running" : "queued",
      historyError: null,
      webhookConfigured: true,
      webhookTarget: webhookBaseUrl
        ? new URL("/api/apify/webhook", webhookBaseUrl).toString()
        : null,
      apifyRunId: immediateRunning
        ? safeString(immediateStart?.body?.apifyRunId || "") || null
        : null,
      startKick: {
        ok: Boolean(immediateStart?.ok),
        status: immediateStart?.status || null,
      },
    });
  } catch (error) {
    console.error("Search error:", error);

    const msg = error?.message || "検索中にエラーが発生しました";

    if (runId) {
      try {
        if (workspaceId) {
          try {
            await releaseRunReservation({
              runId,
              workspaceId,
              billingScope: "posts",
              reason: "search_route_exception",
            });
          } catch (releaseErr) {
            console.error(
              "Failed to release reservation (route catch)",
              releaseErr,
            );
          }
        }

        if (workspaceId) {
          await sql(
            `UPDATE search_runs
             SET status = 'failed', error_message = $1, job_completed_at = now(), job_updated_at = now()
             WHERE id = $2 AND workspace_id = $3`,
            [String(msg).slice(0, 500), runId, workspaceId],
          );
        } else {
          await sql(
            `UPDATE search_runs
             SET status = 'failed', error_message = $1, job_completed_at = now(), job_updated_at = now()
             WHERE id = $2`,
            [String(msg).slice(0, 500), runId],
          );
        }
        if (workspaceId) {
          await notifyRunCompletionBestEffort({ runId, workspaceId });
        }
      } catch (e) {
        console.error("Failed to mark run as failed", e);
      }
    }

    return Response.json(
      {
        success: false,
        runId,
        saved: false,
        status: "failed",
        historyError: msg,
      },
      { status: 500 },
    );
  }
}
