import sql from "@/app/api/utils/sql";
import crypto from "crypto";

export const EMAIL_FROM = "Creator Discovery <noreply@creator-discovery.com>";

function maskEmail(email) {
  if (!email) return null;
  const s = String(email);
  const parts = s.split("@");
  if (parts.length !== 2) return "***";
  const [local, domain] = parts;
  const head = local.slice(0, 1);
  return `${head}***@${domain}`;
}

function createConfigError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function isProductionEnv() {
  const nodeEnv = String(process.env.NODE_ENV || "").toLowerCase();
  const env = String(process.env.ENV || "").toLowerCase();
  return nodeEnv === "production" || env === "production" || env.includes("prod");
}

function parseAllowedOrigins() {
  const raw = process.env.PUBLIC_BASE_URL_ALLOWLIST || "";
  const origins = new Set();

  for (const part of String(raw).split(",")) {
    const s = String(part || "").trim();
    if (!s) continue;
    try {
      origins.add(new URL(s).origin);
    } catch {
      // Ignore malformed entries.
    }
  }

  return origins;
}

function normalizeOrigin(value, labelForError) {
  try {
    return new URL(String(value)).origin;
  } catch {
    throw createConfigError(
      "PUBLIC_BASE_URL_INVALID",
      `${labelForError} が不正なURLです。`,
    );
  }
}

function assertOriginAllowed(origin) {
  const allowlist = parseAllowedOrigins();
  if (!allowlist.size) return;
  if (!allowlist.has(origin)) {
    throw createConfigError(
      "PUBLIC_BASE_URL_NOT_ALLOWED",
      "公開URLが許可ドメインに含まれていません。",
    );
  }
}

// Exported for reuse by other email senders (workspace invites, etc.)
export function getPublicBaseUrlFromRequest(request, options = {}) {
  const strict = options?.strict === true;
  const envUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_CREATE_APP_URL;
  if (envUrl) {
    const origin = normalizeOrigin(envUrl, "APP_URL / NEXT_PUBLIC_CREATE_APP_URL");
    assertOriginAllowed(origin);
    return origin;
  }

  if (strict || isProductionEnv()) {
    throw createConfigError(
      "PUBLIC_BASE_URL_MISSING",
      "本番環境では APP_URL（または NEXT_PUBLIC_CREATE_APP_URL）の設定が必須です。",
    );
  }

  const url = new URL(request.url);
  const proto =
    request.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    url.host;

  if (!host) {
    const origin = normalizeOrigin(url.origin, "request.url origin");
    assertOriginAllowed(origin);
    return origin;
  }

  const origin = normalizeOrigin(`${proto}://${host}`, "request host");
  assertOriginAllowed(origin);
  return origin;
}

async function getLastIssuedAtFromVerificationTable(identifier, tokenHours) {
  // auth_verification_token has no created_at.
  // We infer issue time as (expires - tokenHours).
  const rows = await sql(
    `SELECT expires
     FROM auth_verification_token
     WHERE identifier = $1
     ORDER BY expires DESC
     LIMIT 1`,
    [identifier],
  );

  const expires = rows?.[0]?.expires ? new Date(rows[0].expires) : null;
  if (!expires || Number.isNaN(expires.getTime())) return null;

  const hours = Number(tokenHours);
  const h = Number.isFinite(hours) && hours > 0 ? hours : 24;
  const issuedAt = new Date(expires.getTime() - h * 60 * 60 * 1000);
  return issuedAt;
}

async function insertToken({ identifier, token, expiresAt }) {
  await sql(
    `INSERT INTO auth_verification_token (identifier, token, expires)
     VALUES ($1, $2, $3)`,
    [identifier, token, expiresAt],
  );
}

async function deleteToken({ identifier, token }) {
  try {
    await sql(
      `DELETE FROM auth_verification_token
       WHERE identifier = $1 AND token = $2`,
      [identifier, token],
    );
  } catch (e) {
    console.error(
      "sendVerificationEmail: failed to delete token after error",
      e,
    );
  }
}

// Exported for reuse by other email senders (workspace invites, etc.)
export async function sendViaResend({ from, to, subject, html }) {
  // Direct Resend API call (uses RESEND_API_KEY)
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    const err = new Error("RESEND_API_KEY is missing");
    err.code = "CONFIG_ERROR";
    throw err;
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      html,
    }),
  });

  const text = await res.text().catch(() => "");
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const err = new Error(
      `Resend API error: [${res.status}] ${res.statusText}${text ? ` ${text}` : ""}`,
    );
    err.code = "RESEND_API_ERROR";
    err.resendStatus = res.status;
    err.resendBody = json || text || null;
    throw err;
  }

  const requestId = json?.id ? String(json.id) : null;
  return { requestId };
}

export async function sendEmailVerification({
  request,
  userId,
  email,
  cooldownSeconds = 60,
  tokenHours = 24,
}) {
  const identifier = String(email || "")
    .trim()
    .toLowerCase();
  const masked = maskEmail(identifier);

  if (!identifier) {
    console.warn("sendEmailVerification: missing email", { userId });
    return { ok: false, sent: false, reason: "missing_email" };
  }

  // Cooldown
  try {
    const lastIssuedAt = await getLastIssuedAtFromVerificationTable(
      identifier,
      tokenHours,
    );
    if (lastIssuedAt) {
      const sinceMs = Date.now() - lastIssuedAt.getTime();
      if (sinceMs < cooldownSeconds * 1000) {
        console.warn("sendEmailVerification: rate_limited", {
          userId,
          email: masked,
          cooldownSeconds,
        });
        return { ok: true, sent: false, reason: "rate_limited" };
      }
    }
  } catch (e) {
    // Don't block sending just because cooldown check failed; log and continue.
    console.error("sendEmailVerification: cooldown check failed", e);
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + tokenHours * 60 * 60 * 1000);

  let baseUrl;
  try {
    baseUrl = getPublicBaseUrlFromRequest(request, { strict: true });
  } catch (e) {
    console.error("sendEmailVerification: public base URL unavailable", {
      userId,
      email: masked,
      reason: e?.code || "PUBLIC_BASE_URL_ERROR",
      message: e?.message || null,
    });
    return {
      ok: false,
      sent: false,
      reason: e?.code || "PUBLIC_BASE_URL_ERROR",
    };
  }

  // Insert token first (so verification works even if email is delayed), but delete on send failure.
  try {
    await insertToken({ identifier, token, expiresAt });
  } catch (e) {
    console.error("sendEmailVerification: failed to insert token", e);
    return { ok: false, sent: false, reason: "token_insert_failed" };
  }

  // IMPORTANT: Use a PAGE url (not /api/...) to avoid platform deployments where some GET /api routes
  // fall back to static 404 (nextExport:true). The page will call POST /api/account/verify-email.
  const verifyUrl = `${baseUrl}/account/verify-email?token=${encodeURIComponent(token)}`;

  const from = EMAIL_FROM;
  const subject = "メールアドレスの確認（Creator Discovery）";
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, 'Noto Sans JP', sans-serif; line-height: 1.6;">
      <h2 style="margin: 0 0 12px;">メールアドレスの確認</h2>
      <p style="margin: 0 0 12px;">下のボタンを押してメール認証を完了してください（有効期限: ${tokenHours}時間）。</p>
      <p style="margin: 16px 0;">
        <a href="${verifyUrl}" style="display: inline-block; padding: 10px 14px; background: #111827; color: #ffffff; text-decoration: none; border-radius: 8px;">メール認証を完了する</a>
      </p>
      <p style="margin: 0 0 8px; color: #6B7280; font-size: 12px;">ボタンが押せない場合は、以下のURLをブラウザに貼り付けてください。</p>
      <p style="margin: 0; font-size: 12px; word-break: break-all;">
        <a href="${verifyUrl}">${verifyUrl}</a>
      </p>
    </div>
  `;

  try {
    const { requestId } = await sendViaResend({
      from,
      to: identifier,
      subject,
      html,
    });

    console.log("sendEmailVerification: sent", {
      userId,
      email: masked,
      resendRequestId: requestId,
    });

    return { ok: true, sent: true, resendRequestId: requestId };
  } catch (e) {
    // Delete the token so it can't be used without a delivered email.
    await deleteToken({ identifier, token });

    const logPayload = {
      userId,
      email: masked,
      reason: e?.code || "send_failed",
      resendStatus: e?.resendStatus || null,
      resendRequestId: e?.requestId || null,
      message: e?.message ? String(e.message).slice(0, 200) : null,
    };

    console.error("sendEmailVerification: failed", logPayload);

    return { ok: false, sent: false, reason: e?.code || "send_failed" };
  }
}
