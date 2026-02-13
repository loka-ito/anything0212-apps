import { validateApifyToken } from "@/app/api/search-influencers/validation";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { requireActiveSubscription } from "@/app/api/utils/subscriptionGuard";
import {
  guardRunStart,
  guardWorkspaceSingleRun,
} from "@/app/api/utils/runGuard";
import { getRunCompletionNotificationConfig } from "@/app/api/utils/runCompletionNotifications";
import { parseInputsFromBody } from "./utils/validation";
import { createSearchRunManual } from "./utils/database";
import { handleInstagramRegistration } from "./handlers/instagramHandler";
import { handleYouTubeRegistration } from "./handlers/youtubeHandler";
import { handleXRegistration } from "./handlers/xHandler";
import { handleTikTokRegistration } from "./handlers/tiktokHandler";

// POST /api/creators/manual
export async function POST(request) {
  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;
  const workspaceId = ctx.workspaceId;

  const sub = await requireActiveSubscription(workspaceId);
  if (!sub.ok) return sub.response;

  try {
    const body = await request.json().catch(() => null);
    const platform = String(body?.platform || "instagram").toLowerCase();

    const inputs = parseInputsFromBody(body);

    if (!inputs.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "MISSING_INPUT",
            message: "入力を1件以上指定してください。",
          },
        },
        { status: 400 },
      );
    }

    if (
      platform !== "instagram" &&
      platform !== "youtube" &&
      platform !== "x" &&
      platform !== "tiktok"
    ) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_PLATFORM",
            message: "platform が不正です。",
          },
        },
        { status: 400 },
      );
    }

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
        "creators/manual: failed to load notification settings",
        notifyErr,
      );
      runCompletionEmailEnabled = true;
      runCompletionEmail = null;
    }

    const notificationRequestedAt = new Date().toISOString();
    const notifications = {
      runCompletionEmailEnabled,
      runCompletionEmail,
      requestedAt: notificationRequestedAt,
      sentAt: null,
    };

    // --- Instagram: keep existing behavior (workspace single-run lock)
    if (platform === "instagram") {
      const lock = await guardWorkspaceSingleRun({ workspaceId });
      if (!lock.ok) {
        return Response.json(
          {
            success: false,
            status: "blocked",
            blockReason: lock.blockReason || "another_run_is_running",
            error: {
              code: lock.blockReason?.toUpperCase() || "RUN_BLOCKED",
              message:
                lock.message ||
                "他の実行が進行中のため開始できません。完了後に再度お試しください。",
            },
          },
          { status: 409 },
        );
      }

      // ✅ Phase1 stopgap: IG manual_register も enqueue/cron kick 前に残高チェックを必ず通す
      const guard = await guardRunStart({
        workspaceId,
        platform: "instagram",
        billingScope: "creators",
        estimatedCount: inputs.length,
      });

      if (!guard.ok) {
        console.info("[manual/instagram] blocked", {
          workspaceId,
          platform: "instagram",
          inputsLength: inputs.length,
          blockReason: guard.blockReason || null,
        });

        // 402 にするのは insufficient_credits のときだけ。それ以外は既存どおり。
        const httpStatus =
          guard.blockReason === "insufficient_credits"
            ? 402
            : guard.blockReason === "another_run_is_running"
              ? 409
              : guard.blockReason === "no_active_plan"
                ? 403
                : 400;

        return Response.json(
          {
            success: false,
            status: "blocked",
            blockReason: guard.blockReason || null,
            error: {
              code: guard.blockReason?.toUpperCase() || "RUN_BLOCKED",
              message: guard.message || "実行がブロックされました",
            },
          },
          { status: httpStatus },
        );
      }

      // ✅ NOTE: guard OK のときだけ enqueue/cron kick を許可
      return await handleInstagramRegistration({
        workspaceId,
        inputs,
        body: { ...(body || {}), acceptOnly: true, notifications },
        request,
      });
    }

    // --- Non-Instagram: validate Apify token upfront (cron will need it)
    const tokenValidation = validateApifyToken();
    if (!tokenValidation.valid) {
      return Response.json(
        {
          success: false,
          error: {
            code: "APIFY_TOKEN_MISSING",
            message: tokenValidation.error || "Apify token missing",
          },
        },
        { status: tokenValidation.status || 400 },
      );
    }

    // ✅ NEW: RUN開始前のガード（同時実行チェック + 残高チェック）
    const guard = await guardRunStart({
      workspaceId,
      platform,
      billingScope: "creators",
      estimatedCount: inputs.length,
    });

    if (!guard.ok) {
      const blockedRunId = await createSearchRunManual({
        workspaceId,
        searchQuery: inputs.map((i) => String(i || "")).join(", "),
        results: [],
        creators: [],
        status: "blocked",
        errorMessage: String(guard.message || "実行がブロックされました").slice(
          0,
          4000,
        ),
        creatorId: null,
        apifyRunId: null,
        jobPayload: {
          platform,
          inputs,
          billingScope: "creators",
          blockReason: guard.blockReason || null,
          notifications,
        },
        billingScope: "creators",
        blockReason: guard.blockReason || null,
      });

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
          status: "blocked",
          blockReason: guard.blockReason || null,
          error: {
            code: guard.blockReason?.toUpperCase() || "RUN_BLOCKED",
            message: guard.message || "実行がブロックされました",
          },
        },
        { status: httpStatus },
      );
    }

    // ✅ Non-Instagram: enqueue-only handler (run is created inside the handler)
    if (platform === "youtube") {
      return await handleYouTubeRegistration({
        workspaceId,
        inputs,
        body: { ...(body || {}), acceptOnly: true, notifications },
        request,
      });
    }
    if (platform === "x") {
      return await handleXRegistration({
        workspaceId,
        inputs,
        body: { ...(body || {}), acceptOnly: true, notifications },
        request,
      });
    }
    if (platform === "tiktok") {
      return await handleTikTokRegistration({
        workspaceId,
        inputs,
        body: { ...(body || {}), acceptOnly: true, notifications },
        request,
      });
    }

    return Response.json(
      {
        success: false,
        error: { code: "INVALID_PLATFORM", message: "platform が不正です" },
      },
      { status: 400 },
    );
  } catch (error) {
    console.error("POST /api/creators/manual error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_MANUAL_ADD_FAILED",
          message: error?.message || "手動追加に失敗しました",
        },
      },
      { status: 500 },
    );
  }
}
