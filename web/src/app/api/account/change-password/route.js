import sql from "@/app/api/utils/sql";
import { getToken } from "@auth/core/jwt";
import { hashPassword, verifyPassword } from "../../utils/passwordHash.js";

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
  if (!process.env.AUTH_SECRET) {
    return jsonError(500, "AUTH_SECRET_MISSING", "AUTH_SECRET が未設定です。");
  }

  let jwt = null;
  try {
    jwt = await getToken({
      req: request,
      secret: process.env.AUTH_SECRET,
      secureCookie: !!process.env.AUTH_URL?.startsWith("https"),
    });
  } catch (e) {
    console.error("change-password: getToken failed", e);
    jwt = null;
  }

  if (!jwt?.sub) {
    return jsonError(401, "UNAUTHORIZED", "ログインが必要です。");
  }

  // IMPORTANT: jwt.sub must be treated as string (never Number())
  const userId = String(jwt.sub);

  const body = await request.json().catch(() => null);
  const currentPassword = body?.currentPassword;
  const newPassword = body?.newPassword;

  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    return jsonError(400, "INVALID_INPUT", "入力が不正です。");
  }

  const next = newPassword.trim();
  if (next.length < 8) {
    return jsonError(
      400,
      "WEAK_PASSWORD",
      "新しいパスワードは8文字以上にしてください。",
    );
  }

  try {
    // NOTE: auth.js (Anything internal) uses "userId" column.
    // We keep it as-is for now.
    const accountRows = await loadCredentialsAccountByUserId(userId);

    if (!accountRows?.length) {
      return jsonError(
        400,
        "NO_ACCOUNT",
        "このユーザーの認証情報が見つかりません。",
      );
    }

    const account = accountRows[0];
    const col = pickPasswordColumn(account);
    const storedHash = account?.[col] ? String(account[col]) : "";

    if (!storedHash) {
      return jsonError(
        400,
        "NO_PASSWORD_SET",
        "パスワードが設定されていません。",
      );
    }

    const ok = await verifyPassword(storedHash, currentPassword);
    if (!ok) {
      return jsonError(400, "INVALID_PASSWORD", "現在のパスワードが違います。");
    }

    const hashed = await hashPassword(next);
    const setCol = col === "password_hash" ? "password_hash" : "password";

    await sql(`UPDATE auth_accounts SET ${setCol} = $1 WHERE id = $2`, [
      hashed,
      account.id,
    ]);

    return Response.json({ success: true, data: { updated: true } });
  } catch (e) {
    console.error("change-password: failed", e);
    return jsonError(
      500,
      "CHANGE_PASSWORD_FAILED",
      e?.message || "更新に失敗しました。",
    );
  }
}
