import sql from "@/app/api/utils/sql";
import { auth } from "@/auth";

function jsonError(status, code, message) {
  return Response.json(
    {
      success: false,
      error: { code, message },
    },
    { status },
  );
}

export async function GET() {
  const session = await auth();
  const rawUserId = session?.user?.id;
  const userId = rawUserId != null ? String(rawUserId) : null;

  if (!userId) {
    return jsonError(401, "UNAUTHORIZED", "ログインが必要です。");
  }

  try {
    const rows = await sql(
      `SELECT email, "emailVerified" AS email_verified
       FROM auth_users
       WHERE id = $1
       LIMIT 1`,
      [Number(userId)],
    );

    const email = rows?.[0]?.email ? String(rows[0].email) : null;
    const emailVerifiedAt = rows?.[0]?.email_verified || null;

    return Response.json({
      success: true,
      data: {
        userId,
        email,
        emailVerifiedAt,
        isVerified: Boolean(emailVerifiedAt),
      },
    });
  } catch (e) {
    console.error("GET /api/account/email-verification-status failed", e);
    return jsonError(
      500,
      "EMAIL_STATUS_FAILED",
      "認証状態の取得に失敗しました。",
    );
  }
}
