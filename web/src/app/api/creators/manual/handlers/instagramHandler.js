import sql from "@/app/api/utils/sql";
import { normalizeBase, isValidInstagramUsername } from "../utils/validation";
import { createSearchRunManual } from "../utils/database";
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

export async function handleInstagramRegistration({
  workspaceId,
  inputs,
  body,
  request,
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("handleInstagramRegistration: workspaceId is required");
  }

  const platform = "instagram";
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
      throw new Error("handleInstagramRegistration: runId is required");
    }
    runId = providedRunId;
  } else {
    runId = await createSearchRunManual({
      workspaceId: wid,
      searchQuery: normalizedInputs.join(", ") || "(manual_register)",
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
          platform: "instagram",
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
        "manual_register: failed to write job_payload.manual.runId",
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
          "manual_register[instagram]: failed to mark reservation error",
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

  for (const raw of normalizedInputs) {
    const username = normalizeBase(raw, { lower: true });

    if (!username) {
      results.push({
        input: raw,
        platform,
        success: false,
        error: {
          code: "INVALID_INPUT",
          message: "Instagram username を入力してください。",
        },
      });
      continue;
    }

    if (!isValidInstagramUsername(username)) {
      results.push({
        input: raw,
        platform,
        success: false,
        error: {
          code: "INVALID_INPUT",
          message:
            "Instagram username が不正です（許可: 英数字、ピリオド、アンダースコア）",
        },
      });
      continue;
    }

    const existing = await sql(
      `SELECT id, username, is_archived
       FROM creators
       WHERE workspace_id = $1
         AND platform = $2
         AND LOWER(username) = $3
       ORDER BY id DESC
       LIMIT 1`,
      [wid, platform, username],
    );

    if (existing.length) {
      const ex = existing[0];

      if (ex.is_archived) {
        results.push({
          input: raw,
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

      const creatorId = Number(ex.id);

      try {
        await enqueueCreatorToFetchQueue({
          workspaceId: wid,
          creatorId,
          platform,
        });
      } catch (e) {
        console.error("manual_register: failed to requeue existing creator", e);
      }

      try {
        await ensureRunCreator({
          runId,
          workspaceId: wid,
          platform,
          username,
          creatorId,
        });
      } catch (e) {
        console.error("manual_register: failed to ensure run_creator", e);
      }

      results.push({
        input: raw,
        normalized: username,
        platform,
        success: true,
        data: {
          creatorId,
          username: String(ex.username || ""),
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
         username,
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
         $1, $2, $3, FALSE,
         now(), now(),
         'queued', NULL, 0,
         NULL, NULL, NULL, NULL
       )
       RETURNING id`,
      [wid, platform, username],
    );

    const creatorId = Number(inserted?.[0]?.id);

    try {
      await enqueueCreatorToFetchQueue({
        workspaceId: wid,
        creatorId,
        platform,
      });
    } catch (e) {
      console.error("manual_register: failed to enqueue new creator", e);
    }

    try {
      await ensureRunCreator({
        runId,
        workspaceId: wid,
        platform,
        username,
        creatorId,
      });
    } catch (e) {
      console.error("manual_register: failed to ensure run_creator", e);
    }

    results.push({
      input: raw,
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

  const summary = {
    acceptedCount: normalizedInputs.length,
    successCount,
    failedCount,
    processDeferred: false,
  };

  const isLegacySingle =
    !Array.isArray(body?.inputs) && typeof body?.username === "string";
  if (isLegacySingle && results.length === 1) {
    const r = results[0];
    if (!r.success) {
      const code = r?.error?.code;
      const statusCode =
        code === "CREATOR_ARCHIVED" || code === "CREATOR_ALREADY_EXISTS"
          ? 409
          : 400;
      return Response.json(
        {
          success: false,
          runId,
          status: "queued",
          error: r.error,
          data: r.data || null,
          summary,
        },
        { status: statusCode },
      );
    }

    return Response.json({
      success: true,
      runId,
      status: "queued",
      data: {
        creatorId: r.data.creatorId,
        platform,
        username: r.data.username,
        fetchStatus: r.data.fetchStatus,
      },
      summary,
    });
  }

  return Response.json({
    success: true,
    runId,
    status: "queued",
    data: {
      platform,
      results,
      summary,
    },
  });
}
