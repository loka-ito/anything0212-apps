import sql from "@/app/api/utils/sql";
import { hashPassword } from "../../utils/passwordHash.js";

const RESET_IDENTIFIER_PREFIX = "password_reset:";

function jsonError(status, code, message) {
  return Response.json(
    { success: false, error: { code, message } },
    { status },
  );
}

function pickPasswordColumn(accountRow) {
  const cols =
    accountRow && typeof accountRow === "object" ? Object.keys(accountRow) : [];
  if (cols.includes("password_hash")) return "password_hash";
  return "password";
}

async function loadCredentialsAccountByUserId(userId) {
  // Some environments only have `password`, while others also have `password_hash`.
  // We try the wider query first, then fall back.
  try {
    return await sql(
      `SELECT id, "userId", provider, password, password_hash
       FROM auth_accounts
       WHERE "userId" = $1
         AND provider = 'credentials'
       ORDER BY id ASC
       LIMIT 1`,
      [userId],
    );
  } catch (e) {
    const msg = e?.message ? String(e.message) : "";
    const code = e?.code ? String(e.code) : "";
    const isMissingPasswordHash =
      code === "42703" ||
      (msg.includes("password_hash") && msg.includes("does not exist"));
    if (!isMissingPasswordHash) throw e;

    return await sql(
      `SELECT id, "userId", provider, password
       FROM auth_accounts
       WHERE "userId" = $1
         AND provider = 'credentials'
       ORDER BY id ASC
       LIMIT 1`,
      [userId],
    );
  }
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const token = body?.token ? String(body.token).trim() : "";
  const newPasswordRaw =
    typeof body?.newPassword === "string" ? body.newPassword : "";
  const newPassword = newPasswordRaw.trim();

  if (!token) {
    return jsonError(
      400,
      "MISSING_TOKEN",
      "再設定トークンが指定されていません。",
    );
  }

  if (newPassword.length < 8) {
    return jsonError(
      400,
      "WEAK_PASSWORD",
      "新しいパスワードは8文字以上にしてください。",
    );
  }

  try {
    const tokenRows = await sql(
      `DELETE FROM auth_verification_token
       WHERE token = $1
       RETURNING identifier, expires`,
      [token],
    );

    if (!tokenRows?.length) {
      return jsonError(
        400,
        "INVALID_TOKEN",
        "再設定リンクが無効、または有効期限切れです。",
      );
    }

    const rec = tokenRows[0];
    const identifier = rec?.identifier ? String(rec.identifier) : "";
    if (!identifier.startsWith(RESET_IDENTIFIER_PREFIX)) {
      return jsonError(
        400,
        "INVALID_TOKEN",
        "再設定リンクが無効、または有効期限切れです。",
      );
    }

    const expires = rec?.expires ? new Date(rec.expires) : null;
    if (
      !expires ||
      Number.isNaN(expires.getTime()) ||
      expires.getTime() < Date.now()
    ) {
      return jsonError(
        400,
        "EXPIRED_TOKEN",
        "再設定リンクの有効期限が切れています。",
      );
    }

    const email = identifier.slice(RESET_IDENTIFIER_PREFIX.length).trim();
    if (!email) {
      return jsonError(
        400,
        "INVALID_TOKEN",
        "再設定リンクが無効、または有効期限切れです。",
      );
    }

    const userRows = await sql(
      `SELECT id
       FROM auth_users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [email],
    );
    if (!userRows?.length) {
      return jsonError(
        400,
        "INVALID_TOKEN",
        "再設定リンクが無効、または有効期限切れです。",
      );
    }

    const userId = userRows[0].id;
    const accountRows = await loadCredentialsAccountByUserId(userId);
    if (!accountRows?.length) {
      return jsonError(
        400,
        "NO_PASSWORD_ACCOUNT",
        "このアカウントはパスワード再設定の対象外です。",
      );
    }

    const account = accountRows[0];
    const col = pickPasswordColumn(account);
    const setCol = col === "password_hash" ? "password_hash" : "password";

    const hashed = await hashPassword(newPassword);

    await sql(`UPDATE auth_accounts SET ${setCol} = $1 WHERE id = $2`, [
      hashed,
      account.id,
    ]);

    return Response.json({ success: true });
  } catch (e) {
    console.error("reset-password: failed", e);
    return jsonError(
      500,
      "RESET_PASSWORD_FAILED",
      "パスワード再設定に失敗しました。",
    );
  }
}
