import {
  EMAIL_FROM,
  sendViaResend,
} from "@/app/api/utils/sendVerificationEmail";

function safeText(v) {
  if (typeof v !== "string") return "";
  return v.trim();
}

function buildInviteEmailHtml({ inviterEmail, workspaceName, inviteUrl }) {
  const inviter = safeText(inviterEmail);
  const workspace = safeText(workspaceName);

  const titleText =
    inviter && workspace
      ? `${inviter} さんから ${workspace} への招待`
      : "ワークスペースへの招待";
  const descText = workspace
    ? `${workspace} に招待されました。以下のリンクから参加してください。`
    : "以下のリンクから参加してください。";

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, 'Noto Sans JP', sans-serif; line-height: 1.6;">
      <h2 style="margin: 0 0 12px;">${titleText}</h2>
      <p style="margin: 0 0 12px;">${descText}</p>
      <p style="margin: 16px 0;">
        <a href="${inviteUrl}" style="display: inline-block; padding: 10px 14px; background: #111827; color: #ffffff; text-decoration: none; border-radius: 8px;">招待を受け取る</a>
      </p>
      <p style="margin: 0 0 8px; color: #6B7280; font-size: 12px;">ボタンが押せない場合は、以下のURLをブラウザに貼り付けてください。</p>
      <p style="margin: 0; font-size: 12px; word-break: break-all;">
        <a href="${inviteUrl}">${inviteUrl}</a>
      </p>
    </div>
  `;
}

// Send only. Does NOT build baseUrl or inviteUrl.
// Args are intentionally aligned with requirements.
export async function sendWorkspaceInviteEmail({
  request, // kept for call-site symmetry / future logging. not used right now.
  toEmail,
  inviterEmail,
  workspaceName,
  inviteUrl,
}) {
  const identifier = String(toEmail || "")
    .trim()
    .toLowerCase();

  if (!identifier) {
    console.warn("sendWorkspaceInviteEmail: missing toEmail");
    return {
      ok: false,
      sent: false,
      reason: "missing_email",
      message: "missing toEmail",
    };
  }

  const url = safeText(inviteUrl);
  if (!url) {
    console.warn("sendWorkspaceInviteEmail: missing inviteUrl", {
      toEmail: identifier,
    });
    return {
      ok: false,
      sent: false,
      reason: "missing_invite_url",
      message: "missing inviteUrl",
    };
  }

  const inviter = safeText(inviterEmail);
  const workspace = safeText(workspaceName);

  const subject =
    inviter && workspace
      ? `${inviter} さんから ${workspace} への招待が届きました`
      : "ワークスペースへの招待が届きました";

  const html = buildInviteEmailHtml({
    inviterEmail: inviter,
    workspaceName: workspace,
    inviteUrl: url,
  });

  try {
    const { requestId } = await sendViaResend({
      from: EMAIL_FROM,
      to: identifier,
      subject,
      html,
    });

    console.log("sendWorkspaceInviteEmail: sent", {
      toEmail: identifier,
      inviterEmail: inviter || null,
      workspaceName: workspace || null,
      resendRequestId: requestId,
      // request is available if we want to log request.url later
      hasRequest: !!request,
    });

    return { ok: true, sent: true, resendRequestId: requestId };
  } catch (e) {
    const code = e?.code || "send_failed";
    const message = e?.message || "メール送信に失敗しました";

    console.error("sendWorkspaceInviteEmail: failed", {
      toEmail: identifier,
      reason: code,
      resendStatus: e?.resendStatus || null,
      message: message ? String(message).slice(0, 200) : null,
      hasRequest: !!request,
    });

    return { ok: false, sent: false, reason: code, message };
  }
}
