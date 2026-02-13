import sql from "@/app/api/utils/sql";
import { requireAdmin } from "@/app/api/utils/adminGuard";

function normalizePlatform(p) {
  const v = String(p || "")
    .toLowerCase()
    .trim();
  if (!v) return null;
  if (v === "instagram" || v === "tiktok" || v === "youtube" || v === "x") {
    return v;
  }
  return null;
}

async function getAdjustmentRateId() {
  const rows = await sql(
    `SELECT id
     FROM credit_rates
     WHERE platform = 'adjustment'
       AND unit = 'manual'
       AND effective_from <= now()
       AND (effective_to IS NULL OR effective_to > now())
     ORDER BY effective_from DESC
     LIMIT 1`,
  );

  const id = rows?.[0]?.id != null ? Number(rows[0].id) : null;
  if (!id || !Number.isFinite(id)) {
    throw new Error("credit_rates(adjustment/manual) not found");
  }
  return id;
}

export async function POST(request, { params }) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return admin.response;
  }

  const rawRunId = params?.runId;
  const runId = Number(rawRunId);

  if (!rawRunId || !Number.isFinite(runId) || runId <= 0) {
    return Response.json(
      {
        success: false,
        error: { code: "INVALID_RUN_ID", message: "runId が不正です。" },
      },
      { status: 400 },
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const platform = normalizePlatform(body?.platform);
  if (!platform) {
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_PLATFORM",
          message:
            "platform は instagram/tiktok/youtube/x のいずれかを指定してください。",
        },
      },
      { status: 400 },
    );
  }

  // IMPORTANT: workspace_id is NEVER accepted from the request.
  // Always resolve from DB.
  const rows = await sql(
    `SELECT id, workspace_id, job_payload, pricing_version
     FROM search_runs
     WHERE id = $1
     LIMIT 1`,
    [runId],
  );

  if (!rows.length) {
    return Response.json(
      {
        success: false,
        error: {
          code: "RUN_NOT_FOUND",
          message: "指定された run が見つかりません。",
        },
      },
      { status: 404 },
    );
  }

  const runRow = rows[0];
  const workspaceId = Number(runRow.workspace_id);
  const pricingVersion = runRow.pricing_version
    ? String(runRow.pricing_version)
    : null;

  if (!Number.isFinite(workspaceId) || workspaceId <= 0) {
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_WORKSPACE_ID",
          message: "workspace_id を解決できませんでした。",
        },
      },
      { status: 500 },
    );
  }

  // Safety rule: only allow platform change before billing is finalized
  if (pricingVersion && pricingVersion.trim() !== "") {
    return Response.json(
      {
        success: false,
        error: {
          code: "ALREADY_BILLED",
          message:
            "すでに課金確定済みのrunはplatform変更できません（事故防止）。platform補正 → repair → credit_adjustment の手順で対応してください。",
        },
      },
      { status: 409 },
    );
  }

  const payloadObj =
    runRow.job_payload && typeof runRow.job_payload === "object"
      ? runRow.job_payload
      : null;
  const oldPlatform = payloadObj?.platform ? String(payloadObj.platform) : null;

  try {
    const nextPayloadJsonb = JSON.stringify(platform);

    await sql(
      `UPDATE search_runs
       SET job_payload = jsonb_set(COALESCE(job_payload, '{}'::jsonb), '{platform}', $2::jsonb, true),
           job_updated_at = now()
       WHERE id = $1`,
      [runId, nextPayloadJsonb],
    );
  } catch (e) {
    console.error(
      "admin set-platform: failed to update search_runs.job_payload",
      e,
    );
    return Response.json(
      {
        success: false,
        error: {
          code: "UPDATE_FAILED",
          message: e?.message || "platform の更新に失敗しました。",
        },
      },
      { status: 500 },
    );
  }

  // Audit log (prefer DB record).
  // NOTE: We intentionally set run_id=runId and UPSERT to avoid infinite log growth
  // for repeated set-platform calls on the same run.
  try {
    const rateId = await getAdjustmentRateId();
    const at = new Date().toISOString();

    const meta = {
      runId,
      oldPlatform,
      newPlatform: platform,
      actorUserId: String(admin.userId),
      at, // firstAt (created)
    };

    await sql(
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
        reason
      ) VALUES (
        $1,
        $2,
        'admin_platform_correction',
        0,
        $3,
        0,
        $4::jsonb,
        $5,
        'admin_correction',
        $6
      )
      ON CONFLICT (workspace_id, event_type, run_id) WHERE run_id IS NOT NULL
      DO UPDATE SET
        user_id = EXCLUDED.user_id,
        source = EXCLUDED.source,
        reason = EXCLUDED.reason,
        -- keep created_at immutable; store update time inside meta.updatedAt
        meta = jsonb_set(
          jsonb_set(
            EXCLUDED.meta,
            '{at}',
            COALESCE(credit_events.meta->'at', EXCLUDED.meta->'at'),
            true
          ),
          '{updatedAt}',
          EXCLUDED.meta->'at',
          true
        )`,
      [
        workspaceId,
        String(admin.userId),
        rateId,
        JSON.stringify(meta),
        runId,
        `set-platform ${oldPlatform || "(none)"} -> ${platform}`,
      ],
    );

    console.log(
      `[admin] platform corrected runId=${runId} workspaceId=${workspaceId} ${oldPlatform || "(none)"}->${platform} by=${String(admin.userId)}`,
    );
  } catch (e) {
    console.error("admin set-platform: failed to record audit event", e);
    // Do not fail the main action if audit insert fails, but log loudly.
  }

  return Response.json({
    success: true,
    data: {
      runId,
      workspaceId,
      oldPlatform,
      platform,
    },
  });
}
