import sql from "@/app/api/utils/sql";
import {
  EMAIL_FROM,
  sendViaResend,
} from "@/app/api/utils/sendVerificationEmail";

function normalizeUserId(rawUserId) {
  if (rawUserId == null) return null;
  const s = String(rawUserId).trim();
  return s || null;
}

function safeText(value) {
  const s = String(value == null ? "" : value);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isFinalStatus(status) {
  const s = String(status || "").toLowerCase();
  return s === "saved" || s === "saved_with_warnings" || s === "failed";
}

function buildRunCompletionEmail({ runId, status, searchQuery }) {
  const success = String(status || "")
    .toLowerCase()
    .startsWith("saved");
  const subject = success
    ? `データ取得が完了しました（Run #${runId}）`
    : `データ取得が完了しました（要確認: Run #${runId}）`;

  const safeQuery = safeText(searchQuery || "-");
  const safeStatus = safeText(status || "unknown");

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,'Noto Sans JP',sans-serif;line-height:1.6;color:#111827;">
      <h2 style="margin:0 0 12px;font-size:20px;">データ取得が完了しました</h2>
      <p style="margin:0 0 12px;">Run #${Number(
        runId,
      )} の処理が完了しました。</p>
      <div style="margin:0 0 10px;padding:12px;border:1px solid #E5E7EB;border-radius:10px;background:#F9FAFB;">
        <div style="font-size:12px;color:#6B7280;">ステータス</div>
        <div style="font-size:14px;font-weight:600;">${safeStatus}</div>
        <div style="margin-top:8px;font-size:12px;color:#6B7280;">検索キーワード</div>
        <div style="font-size:14px;word-break:break-all;">${safeQuery}</div>
      </div>
      <p style="margin:0;color:#6B7280;font-size:12px;">通知設定はアカウント > 通知 から変更できます。</p>
    </div>
  `;

  return { subject, html };
}

export async function ensureUserNotificationSettingsTable() {
  await sql(`
    CREATE TABLE IF NOT EXISTS user_notification_settings (
      user_id TEXT PRIMARY KEY,
      run_completion_email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
}

export async function getUserPrimaryEmail({ userId }) {
  const normalizedUserId = normalizeUserId(userId);
  if (!normalizedUserId) return null;

  const rows = await sql(
    `SELECT email
     FROM auth_users
     WHERE id::text = $1
     LIMIT 1`,
    [normalizedUserId],
  );

  const email = rows?.[0]?.email ? String(rows[0].email).trim() : "";
  return email || null;
}

export async function getRunCompletionEmailEnabled({ userId }) {
  const normalizedUserId = normalizeUserId(userId);
  if (!normalizedUserId) return true;

  await ensureUserNotificationSettingsTable();

  const rows = await sql(
    `SELECT run_completion_email_enabled
     FROM user_notification_settings
     WHERE user_id = $1
     LIMIT 1`,
    [normalizedUserId],
  );

  if (!rows?.length) return true;
  return rows[0]?.run_completion_email_enabled !== false;
}

export async function setRunCompletionEmailEnabled({ userId, enabled }) {
  const normalizedUserId = normalizeUserId(userId);
  if (!normalizedUserId) {
    throw new Error("userId is required");
  }

  await ensureUserNotificationSettingsTable();

  const nextEnabled = enabled !== false;
  await sql(
    `INSERT INTO user_notification_settings (user_id, run_completion_email_enabled, updated_at)
     VALUES ($1, $2, now())
     ON CONFLICT (user_id)
     DO UPDATE SET
       run_completion_email_enabled = EXCLUDED.run_completion_email_enabled,
       updated_at = now()`,
    [normalizedUserId, nextEnabled],
  );

  return nextEnabled;
}

export async function getRunCompletionNotificationConfig({ userId }) {
  const [runCompletionEmailEnabled, email] = await Promise.all([
    getRunCompletionEmailEnabled({ userId }),
    getUserPrimaryEmail({ userId }),
  ]);

  return {
    runCompletionEmailEnabled,
    email,
  };
}

export async function maybeSendRunCompletionNotification({
  runId,
  workspaceId,
}) {
  const rid = Number(runId);
  const wid = Number(workspaceId);
  if (!Number.isFinite(rid) || rid <= 0) {
    return { sent: false, skipped: true, reason: "invalid_run_id" };
  }
  if (!Number.isFinite(wid) || wid <= 0) {
    return { sent: false, skipped: true, reason: "invalid_workspace_id" };
  }

  const rows = await sql(
    `SELECT id, status, search_query, job_payload
     FROM search_runs
     WHERE id = $1 AND workspace_id = $2
     LIMIT 1`,
    [rid, wid],
  );

  const run = rows?.[0] || null;
  if (!run) {
    return { sent: false, skipped: true, reason: "run_not_found" };
  }

  const status = String(run.status || "").toLowerCase();
  if (!isFinalStatus(status)) {
    return { sent: false, skipped: true, reason: "status_not_final" };
  }

  const payload =
    run.job_payload && typeof run.job_payload === "object"
      ? run.job_payload
      : {};
  const notifications =
    payload?.notifications && typeof payload.notifications === "object"
      ? payload.notifications
      : {};

  const isEnabled = notifications?.runCompletionEmailEnabled !== false;
  const targetEmail = notifications?.runCompletionEmail
    ? String(notifications.runCompletionEmail).trim()
    : "";
  const sentAt = notifications?.sentAt ? String(notifications.sentAt) : "";

  if (!isEnabled) {
    return { sent: false, skipped: true, reason: "disabled" };
  }
  if (!targetEmail) {
    return { sent: false, skipped: true, reason: "missing_email" };
  }
  if (sentAt) {
    return { sent: false, skipped: true, reason: "already_sent" };
  }

  const mail = buildRunCompletionEmail({
    runId: rid,
    status,
    searchQuery: run.search_query || "",
  });

  try {
    const sendResult = await sendViaResend({
      from: EMAIL_FROM,
      to: targetEmail,
      subject: mail.subject,
      html: mail.html,
    });

    const nextPayload = {
      ...payload,
      notifications: {
        ...notifications,
        sentAt: new Date().toISOString(),
        sentStatus: status,
      },
    };

    await sql(
      `UPDATE search_runs
       SET job_payload = $1::jsonb,
           job_updated_at = now()
       WHERE id = $2 AND workspace_id = $3`,
      [JSON.stringify(nextPayload), rid, wid],
    );

    return {
      sent: true,
      skipped: false,
      requestId: sendResult?.requestId || null,
    };
  } catch (e) {
    console.error("maybeSendRunCompletionNotification failed", {
      runId: rid,
      workspaceId: wid,
      message: e?.message || null,
    });

    return {
      sent: false,
      skipped: false,
      error: e?.message || "send_failed",
    };
  }
}
