import sql from "@/app/api/utils/sql";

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

export async function getEmailVerifiedAt({ rawUserId }) {
  const userIdNum = Number(rawUserId);
  if (!Number.isFinite(userIdNum) || userIdNum <= 0) {
    return { ok: false, emailVerifiedAt: null };
  }

  const rows = await sql(
    `SELECT "emailVerified" AS email_verified
     FROM auth_users
     WHERE id = $1
     LIMIT 1`,
    [userIdNum],
  );

  const emailVerifiedAt = rows?.[0]?.email_verified || null;
  return { ok: true, emailVerifiedAt };
}

export async function requireEmailVerified({
  rawUserId,
  reason = "write",
} = {}) {
  try {
    const { ok, emailVerifiedAt } = await getEmailVerifiedAt({ rawUserId });

    // If we can't read, fail closed (safer for write paths)
    if (!ok) {
      return {
        ok: false,
        response: jsonError(
          403,
          "EMAIL_NOT_VERIFIED",
          "メール認証が完了していません。受信箱をご確認ください。",
          { reason: "unknown_user" },
        ),
      };
    }

    if (!emailVerifiedAt) {
      return {
        ok: false,
        response: jsonError(
          403,
          "EMAIL_NOT_VERIFIED",
          "メール認証が完了していません。受信箱をご確認ください。",
          { reason },
        ),
      };
    }

    return { ok: true, emailVerifiedAt };
  } catch (e) {
    console.error("requireEmailVerified: failed", e);
    return {
      ok: false,
      response: jsonError(
        403,
        "EMAIL_NOT_VERIFIED",
        "メール認証が完了していません。受信箱をご確認ください。",
        { reason: "check_failed" },
      ),
    };
  }
}
