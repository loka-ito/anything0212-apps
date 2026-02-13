import sql from "@/app/api/utils/sql";
import { auth } from "@/auth";

function jsonError(status, code, message, extra = null) {
  return Response.json(
    {
      success: false,
      error: {
        code,
        message,
        ...(extra && typeof extra === "object" ? { extra } : {}),
      },
    },
    { status },
  );
}

/**
 * Product-admin guard (global, cross-workspace).
 *
 * Definition (current): auth_users.role === 'admin'
 * - 401: unauthenticated
 * - 403: authenticated but not admin
 */
export async function requireAdmin() {
  const session = await auth();

  const userIdRaw = session?.user?.id;
  const userId = userIdRaw != null ? String(userIdRaw) : null;

  if (!userId) {
    return {
      ok: false,
      response: jsonError(401, "UNAUTHORIZED", "ログインが必要です。"),
    };
  }

  let role = null;
  let emailVerifiedAt = null;
  try {
    const rows = await sql(
      `SELECT role, "emailVerified" AS email_verified
       FROM auth_users
       WHERE id = $1
       LIMIT 1`,
      [Number(userId)],
    );

    role = rows?.[0]?.role ? String(rows[0].role) : null;
    emailVerifiedAt = rows?.[0]?.email_verified || null;
  } catch (e) {
    console.error("requireAdmin: failed to read auth_users.role", e);
    return {
      ok: false,
      response: jsonError(
        500,
        "ADMIN_CHECK_FAILED",
        "管理者権限の確認に失敗しました。",
      ),
    };
  }

  // Admin endpoints are sensitive. Require verified email.
  if (!emailVerifiedAt) {
    return {
      ok: false,
      response: jsonError(
        403,
        "EMAIL_NOT_VERIFIED",
        "メール認証が完了していません。受信箱をご確認ください。",
      ),
    };
  }

  if (role !== "admin") {
    return {
      ok: false,
      response: jsonError(403, "FORBIDDEN", "管理者権限が必要です。"),
    };
  }

  return {
    ok: true,
    userId,
    rawUserId: userIdRaw,
    email: session?.user?.email ? String(session.user.email) : null,
    role,
  };
}

export default requireAdmin;
