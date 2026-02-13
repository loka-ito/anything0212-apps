import crypto from "crypto";
import sql from "@/app/api/utils/sql";
import {
  EMAIL_FROM,
  getPublicBaseUrlFromRequest,
  sendViaResend,
} from "../../utils/sendVerificationEmail.js";

const RESET_IDENTIFIER_PREFIX = "password_reset:";
const RESET_TOKEN_HOURS = 2;
const RESEND_COOLDOWN_SECONDS = 60;

function jsonOk() {
  // Always success:true to avoid revealing whether the email exists.
  return Response.json({ success: true });
}

function normalizeEmail(value) {
  if (!value) return null;
  const s = String(value).trim().toLowerCase();
  return s || null;
}

function buildResetEmailHtml({ resetUrl, tokenHours }) {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, 'Noto Sans JP', sans-serif; line-height: 1.6;">
      <h2 style="margin: 0 0 12px;">パスワード再設定</h2>
      <p style="margin: 0 0 12px;">以下のボタンから新しいパスワードを設定してください（有効期限: ${tokenHours}時間）。</p>
      <p style="margin: 16px 0;">
        <a href="${resetUrl}" style="display: inline-block; padding: 10px 14px; background: #007AFF; color: #ffffff; text-decoration: none; border-radius: 8px;">パスワードを再設定する</a>
      </p>
      <p style="margin: 0 0 8px; color: #6B7280; font-size: 12px;">ボタンが押せない場合は、以下のURLをブラウザに貼り付けてください。</p>
      <p style="margin: 0; font-size: 12px; word-break: break-all;">
        <a href="${resetUrl}">${resetUrl}</a>
      </p>
    </div>
  `;
}

async function isWithinCooldown(identifier) {
  const rows = await sql(
    `SELECT expires
     FROM auth_verification_token
     WHERE identifier = $1
     ORDER BY expires DESC
     LIMIT 1`,
    [identifier],
  );

  const expires = rows?.[0]?.expires ? new Date(rows[0].expires) : null;
  if (!expires || Number.isNaN(expires.getTime())) return false;

  const issuedAt = new Date(
    expires.getTime() - RESET_TOKEN_HOURS * 60 * 60 * 1000,
  );
  const elapsed = Date.now() - issuedAt.getTime();
  return elapsed >= 0 && elapsed < RESEND_COOLDOWN_SECONDS * 1000;
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  if (!email) return jsonOk();

  try {
    const userRows = await sql(
      `SELECT id
       FROM auth_users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [email],
    );
    if (!userRows?.length) return jsonOk();

    const identifier = `${RESET_IDENTIFIER_PREFIX}${email}`;
    const throttled = await isWithinCooldown(identifier);
    if (throttled) return jsonOk();

    let baseUrl;
    try {
      baseUrl = getPublicBaseUrlFromRequest(request, { strict: true });
    } catch (baseErr) {
      console.error("forgot-password: public base URL unavailable", baseErr);
      return jsonOk();
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + RESET_TOKEN_HOURS * 60 * 60 * 1000);

    await sql(
      `INSERT INTO auth_verification_token (identifier, token, expires)
       VALUES ($1, $2, $3)`,
      [identifier, token, expiresAt],
    );

    const resetUrl = `${baseUrl}/account/reset-password?token=${encodeURIComponent(token)}`;

    const html = buildResetEmailHtml({
      resetUrl,
      tokenHours: RESET_TOKEN_HOURS,
    });

    try {
      await sendViaResend({
        from: EMAIL_FROM,
        to: email,
        subject: "パスワード再設定（ULKA）",
        html,
      });
    } catch (sendErr) {
      // Do not leave undelivered usable tokens.
      await sql(
        `DELETE FROM auth_verification_token
         WHERE identifier = $1 AND token = $2`,
        [identifier, token],
      );
      console.error("forgot-password: send failed", sendErr);
    }

    return jsonOk();
  } catch (e) {
    console.error("forgot-password: failed", e);
    return jsonOk();
  }
}
