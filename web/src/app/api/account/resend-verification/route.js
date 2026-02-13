import sql from "@/app/api/utils/sql";
import { auth } from "@/auth";
import { sendEmailVerification } from "../../utils/sendVerificationEmail.js";

function jsonOk() {
  // Always success:true to avoid information leaks
  return Response.json({ success: true });
}

function normalizeEmail(v) {
  if (!v) return null;
  const s = String(v).trim().toLowerCase();
  return s || null;
}

function maskEmail(email) {
  if (!email) return null;
  const parts = String(email).split("@");
  if (parts.length !== 2) return "***";
  const [local, domain] = parts;
  return `${local.slice(0, 1)}***@${domain}`;
}

export async function POST(request) {
  // External response is always success:true (unless unauthenticated).
  const session = await auth();
  const rawUserId = session?.user?.id;
  const userId = rawUserId != null ? String(rawUserId) : null;
  const email = normalizeEmail(session?.user?.email);

  if (!userId) {
    return Response.json(
      {
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "ログインが必要です。",
        },
      },
      { status: 401 },
    );
  }

  // Check current verification state (for internal logs only)
  let emailVerifiedAt = null;
  try {
    const rows = await sql(
      `SELECT "emailVerified" AS email_verified
       FROM auth_users
       WHERE id = $1
       LIMIT 1`,
      [Number(userId)],
    );
    emailVerifiedAt = rows?.[0]?.email_verified || null;
  } catch (e) {
    console.error(
      "resend-verification: failed to read auth_users.emailVerified",
      {
        userId,
        email: maskEmail(email),
        error: e?.message || String(e),
      },
    );
    // still return success:true to avoid breaking UI flows
    return jsonOk();
  }

  if (emailVerifiedAt) {
    // Already verified: do nothing, but keep success:true
    console.log("resend-verification: already_verified", {
      userId,
      email: maskEmail(email),
    });
    return jsonOk();
  }

  // Not verified -> attempt send
  const result = await sendEmailVerification({
    request,
    userId,
    email,
    cooldownSeconds: 60,
    tokenHours: 24,
  });

  // Always respond success:true, but keep internal logs on failures
  if (!result.ok) {
    console.error("resend-verification: send attempt failed", {
      userId,
      email: maskEmail(email),
      reason: result.reason,
    });
  }

  return jsonOk();
}
