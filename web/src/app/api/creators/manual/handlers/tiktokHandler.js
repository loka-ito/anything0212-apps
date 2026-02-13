import sql from "@/app/api/utils/sql";
import { createSearchRunManual } from "../utils/database";
import { normalizeBase, isValidTikTokUsername } from "../utils/validation";
import {
  enqueueCreatorToFetchQueue,
  ensureRunCreator,
  fireAndForgetKickProcessCreatorsFetchQueue,
  reserveManualRegistrationRun,
  uniquePreserveOrder,
} from "../utils/common";
import { fireAndForgetKickProcessManualRegisterRun } from "../utils/processKick";

function safeInt(v, fallback = 0) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return n;
}

export async function handleTikTokRegistration({
  workspaceId,
  inputs,
  body,
  request,
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("handleTikTokRegistration: workspaceId is required");
  }

  const platform = "tiktok";
  const deferQueue = !!body?.deferQueue;
  const acceptOnly = !!body?.acceptOnly;
  const skipPrepare = !!body?.skipPrepare;
  const deferProcessKick = !!body?.deferProcessKick;
  const providedRunId = safeInt(body?.runId, 0);
  const notifications =
    body?.notifications && typeof body.notifications === "object"
      ? body.notifications
      : null;

  const normalizedInputs = uniquePreserveOrder(
    (Array.isArray(inputs) ? inputs : []).map((raw) =>
      normalizeBase(raw, { lower: true }),
    ),
  );

  let runId = null;

  if (skipPrepare) {
    if (!providedRunId) {
      throw new Error("handleTikTokRegistration: runId is required");
    }
    runId = providedRunId;
  } else {
    runId = await createSearchRunManual({
      workspaceId: wid,
      searchQuery: normalizedInputs.join(", ") || "(manual_register:tiktok)",
      results: [],
      creators: [],
      status: "queued",
      errorMessage: null,
      creatorId: null,
      apifyRunId: null,
      jobPayload: {
        billingScope: "creators",
        ...(notifications ? { notifications } : {}),
        manual: {
          platform,
          inputs: normalizedInputs,
          phase: "accepted",
        },
      },
      billingScope: "creators",
    });

    try {
      await sql(
        `UPDATE search_runs
         SET job_payload = jsonb_set(
           COALESCE(job_payload, '{}'::jsonb),
           '{manual,runId}',
           to_jsonb($1::bigint),
           true
         ),
         job_updated_at = now()
         WHERE id = $1 AND workspace_id = $2`,
        [runId, wid],
      );
    } catch (e) {
      console.error(
        "manual_register[tiktok]: failed to write job_payload.manual.runId",
        e,
      );
    }

    try {
      await reserveManualRegistrationRun({
        runId,
        workspaceId: wid,
        platform,
        estimatedCount: normalizedInputs.length,
      });
    } catch (e) {
      const blockReason = String(e?.blockReason || "reservation_failed");
      const nextStatus =
        blockReason === "reservation_failed" ? "failed" : "blocked";
      const message = e?.message || "クレジット予約に失敗しました。";

      try {
        await sql(
          `UPDATE search_runs
           SET status = $1,
               block_reason = $2,
               error_message = $3,
               job_completed_at = now(),
               job_updated_at = now()
           WHERE id = $4 AND workspace_id = $5`,
          [nextStatus, blockReason, String(message).slice(0, 4000), runId, wid],
        );
      } catch (updateErr) {
        console.error(
          "manual_register[tiktok]: failed to mark reservation error",
          updateErr,
        );
      }

      return Response.json(
        {
          success: false,
          runId,
          status: nextStatus,
          blockReason,
          error: {
            code: String(e?.code || "RESERVATION_FAILED"),
            message,
          },
        },
        { status: Number(e?.httpStatus || 500) },
      );
    }
  }

  if (acceptOnly) {
    if (!deferProcessKick) {
      fireAndForgetKickProcessManualRegisterRun({ request, runId });
    }

    return Response.json({
      success: true,
      runId,
      status: "queued",
      data: {
        platform,
        summary: {
          acceptedCount: normalizedInputs.length,
          successCount: 0,
          failedCount: 0,
          processDeferred: true,
        },
      },
    });
  }

  const results = [];

  for (const username of normalizedInputs) {
    if (!username || !isValidTikTokUsername(username)) {
      results.push({
        input: username,
        platform,
        success: false,
        error: {
          code: "INVALID_INPUT",
          message: "TikTok username が不正です（許可: 英数字と._、2〜24文字）",
        },
      });
      continue;
    }

    const profileUrl = `https://www.tiktok.com/@${encodeURIComponent(
      username,
    )}`;

    const existing = await sql(
      `SELECT id, username, is_archived
       FROM creators
       WHERE workspace_id = $1
         AND platform = $2
         AND LOWER(username) = LOWER($3)
       ORDER BY id DESC
       LIMIT 1`,
      [wid, platform, username],
    );

    let creatorId = null;

    if (existing.length) {
      const ex = existing[0];

      if (ex.is_archived) {
        results.push({
          input: username,
          normalized: username,
          platform,
          success: false,
          error: {
            code: "CREATOR_ARCHIVED",
            message: "このクリエイターはアーカイブ済みです。",
          },
          data: {
            creatorId: Number(ex.id),
            username: String(ex.username || ""),
            isArchived: true,
          },
        });
        continue;
      }

      creatorId = Number(ex.id);

      try {
        await sql(
          `UPDATE creators
           SET profile_url = $3,
               updated_at = now()
           WHERE workspace_id = $1 AND id = $2`,
          [wid, creatorId, profileUrl],
        );
      } catch (e) {
        console.error(
          "manual_register[tiktok]: failed to update profile_url",
          e,
        );
      }

      await enqueueCreatorToFetchQueue({
        workspaceId: wid,
        creatorId,
        platform,
      });
      await ensureRunCreator({
        runId,
        workspaceId: wid,
        platform,
        username,
        creatorId,
      });

      results.push({
        input: username,
        normalized: username,
        platform,
        success: true,
        data: {
          creatorId,
          username: String(ex.username || username),
          fetchStatus: "queued",
          requeued: true,
        },
      });
      continue;
    }

    const inserted = await sql(
      `INSERT INTO creators (
         workspace_id,
         platform,
         platform_user_id,
         username,
         profile_url,
         is_archived,
         created_at,
         updated_at,
         fetch_status,
         fetch_error,
         fetch_attempts,
         fetch_next_attempt_at,
         fetch_started_at,
         fetch_last_attempt_at,
         fetch_completed_at
       ) VALUES (
         $1, $2, NULL, $3, $4, FALSE,
         now(), now(),
         'queued', NULL, 0,
         NULL, NULL, NULL, NULL
       )
       RETURNING id`,
      [wid, platform, username, profileUrl],
    );

    creatorId = Number(inserted?.[0]?.id);

    await enqueueCreatorToFetchQueue({ workspaceId: wid, creatorId, platform });
    await ensureRunCreator({
      runId,
      workspaceId: wid,
      platform,
      username,
      creatorId,
    });

    results.push({
      input: username,
      normalized: username,
      platform,
      success: true,
      data: {
        creatorId,
        username,
        fetchStatus: "queued",
      },
    });
  }

  const successCount = results.filter((r) => r.success).length;
  const failedCount = results.length - successCount;

  if (successCount > 0 && !deferQueue) {
    setTimeout(() => {
      fireAndForgetKickProcessCreatorsFetchQueue({ request, runId });
    }, 0);
  }

  return Response.json({
    success: true,
    runId,
    status: "queued",
    data: {
      platform,
      results,
      summary: {
        acceptedCount: normalizedInputs.length,
        successCount,
        failedCount,
        processDeferred: false,
      },
    },
  });
}
