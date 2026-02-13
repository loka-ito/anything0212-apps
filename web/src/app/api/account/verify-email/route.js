import sql from "@/app/api/utils/sql";
import { auth } from "@/auth";

function redirectTo(url) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: url,
    },
  });
}

function jsonError(status, code, message) {
  return Response.json(
    {
      success: false,
      error: {
        code,
        message,
      },
    },
    {
      status,
      headers: {
        // Helpful for debugging with curl (separate from platform headers like x-matched-path)
        "x-app-handler": "account-verify-email",
      },
    },
  );
}

function jsonOk(payload) {
  return Response.json(payload, {
    status: 200,
    headers: {
      "x-app-handler": "account-verify-email",
    },
  });
}

export async function GET(request) {
  const url = new URL(request.url);
  const tokenRaw = url.searchParams.get("token");
  const token = tokenRaw ? String(tokenRaw).trim() : "";

  if (!token) {
    return redirectTo("/account/verify?error=missing_token");
  }

  try {
    // 1) token lookup (must be unexpired)
    const rows = await sql(
      `SELECT identifier, token, expires
       FROM auth_verification_token
       WHERE token = $1
       LIMIT 1`,
      [token],
    );

    if (!rows.length) {
      return redirectTo("/account/verify?error=invalid_token");
    }

    const rec = rows[0];
    const expires = rec.expires ? new Date(rec.expires) : null;
    if (!expires || expires.getTime() < Date.now()) {
      // Consume anyway (single-use)
      await sql(
        `DELETE FROM auth_verification_token WHERE identifier = $1 AND token = $2`,
        [String(rec.identifier), token],
      );
      return redirectTo("/account/verify?error=expired");
    }

    const identifier = String(rec.identifier || "")
      .trim()
      .toLowerCase();

    // 2) find user by email
    const userRows = await sql(
      `SELECT id, "emailVerified"
       FROM auth_users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [identifier],
    );

    if (!userRows.length) {
      // Consume token anyway
      await sql(
        `DELETE FROM auth_verification_token WHERE identifier = $1 AND token = $2`,
        [identifier, token],
      );
      return redirectTo("/account/verify?error=user_not_found");
    }

    const userId = userRows[0].id;

    // 3) mark verified (idempotent)
    await sql(
      `UPDATE auth_users
       SET "emailVerified" = COALESCE("emailVerified", now())
       WHERE id = $1`,
      [Number(userId)],
    );

    // 4) consume token (single-use)
    await sql(
      `DELETE FROM auth_verification_token WHERE identifier = $1 AND token = $2`,
      [identifier, token],
    );

    // 5) redirect
    const session = await auth();
    const sessionEmail = session?.user?.email
      ? String(session.user.email).trim().toLowerCase()
      : null;

    if (sessionEmail && sessionEmail === identifier) {
      return redirectTo("/account/security?verified=1");
    }

    return redirectTo("/account/signin?verified=1");
  } catch (e) {
    console.error("GET /api/account/verify-email failed", e);
    return redirectTo("/account/verify?error=server_error");
  }
}

// Main verification path: page (/account/verify-email) calls this POST.
// IMPORTANT: Always return JSON (even on errors) for the client page.
export async function POST(request) {
  let identifierForCleanup = null;
  let tokenForCleanup = null;

  try {
    const body = await request.json().catch(() => ({}));
    const tokenRaw = body?.token;
    const token = tokenRaw ? String(tokenRaw).trim() : "";
    tokenForCleanup = token;

    if (!token) {
      return jsonError(
        400,
        "MISSING_TOKEN",
        "認証トークンが指定されていません。",
      );
    }

    // 1) token lookup
    const tokenRows = await sql(
      `SELECT identifier, expires
       FROM auth_verification_token
       WHERE token = $1
       LIMIT 1`,
      [token],
    );

    if (!tokenRows?.length) {
      return jsonError(400, "INVALID_TOKEN", "認証トークンが無効です。");
    }

    const rec = tokenRows[0];
    const identifier = String(rec.identifier || "")
      .trim()
      .toLowerCase();
    identifierForCleanup = identifier;

    const expires = rec.expires ? new Date(rec.expires) : null;
    if (
      !expires ||
      Number.isNaN(expires.getTime()) ||
      expires.getTime() < Date.now()
    ) {
      // Consume token even on expiry (single-use)
      await sql(
        `DELETE FROM auth_verification_token WHERE identifier = $1 AND token = $2`,
        [identifier, token],
      );
      return jsonError(
        400,
        "EXPIRED_TOKEN",
        "認証トークンの有効期限が切れています。",
      );
    }

    // 2) user lookup by email
    const userRows = await sql(
      `SELECT id, email
       FROM auth_users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [identifier],
    );

    if (!userRows?.length) {
      // Consume token even if user doesn't exist (single-use)
      await sql(
        `DELETE FROM auth_verification_token WHERE identifier = $1 AND token = $2`,
        [identifier, token],
      );
      return jsonError(
        400,
        "USER_NOT_FOUND",
        "ユーザーが見つかりませんでした。",
      );
    }

    const userId = userRows[0].id;

    // 3) mark verified (idempotent)
    await sql(
      `UPDATE auth_users
       SET "emailVerified" = COALESCE("emailVerified", now())
       WHERE id = $1`,
      [Number(userId)],
    );

    // 4) consume token (single-use)
    await sql(
      `DELETE FROM auth_verification_token WHERE identifier = $1 AND token = $2`,
      [identifier, token],
    );

    // 5) decide redirect based on current session
    const session = await auth();
    const sessionEmail = session?.user?.email
      ? String(session.user.email).trim().toLowerCase()
      : null;

    const redirectTo =
      sessionEmail && sessionEmail === identifier
        ? "/account/security?verified=1"
        : "/account/signin?verified=1";

    return jsonOk({ success: true, redirectTo });
  } catch (e) {
    console.error("POST /api/account/verify-email failed", e);

    // Best-effort token consumption even on unexpected errors.
    try {
      if (identifierForCleanup && tokenForCleanup) {
        await sql(
          `DELETE FROM auth_verification_token WHERE identifier = $1 AND token = $2`,
          [identifierForCleanup, tokenForCleanup],
        );
      }
    } catch (cleanupErr) {
      console.error(
        "POST /api/account/verify-email cleanup failed",
        cleanupErr,
      );
    }

    return jsonError(500, "SERVER_ERROR", "サーバーエラーが発生しました。");
  }
}
