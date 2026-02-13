import { randomUUID } from "crypto";
import sql from "@/app/api/utils/sql";
import { auth } from "@/auth";
import { getPublicBaseUrlFromRequest } from "@/app/api/utils/sendVerificationEmail";
import { sendWorkspaceInviteEmail } from "@/app/api/utils/sendWorkspaceInviteEmail";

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

function parseWorkspaceIdParam(params) {
  const raw = params?.id;
  const n = Number(raw);
  if (!raw || !Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

async function requireOwnerForWorkspace({ workspaceId }) {
  const session = await auth();
  const actorUserId = session?.user?.id ? String(session.user.id) : null;
  const actorRawUserId = session?.user?.id ?? null;

  if (!actorUserId) {
    return {
      ok: false,
      response: jsonError(401, "UNAUTHORIZED", "ログインが必要です。"),
    };
  }

  const rows = await sql(
    `SELECT role
     FROM workspace_members
     WHERE workspace_id = $1 AND user_id = $2
     LIMIT 1`,
    [Number(workspaceId), actorUserId],
  );

  if (!rows.length) {
    return {
      ok: false,
      response: jsonError(
        403,
        "FORBIDDEN_WORKSPACE",
        "この workspace にアクセスできません。",
      ),
    };
  }

  const role = rows?.[0]?.role ? String(rows[0].role) : null;
  if (role !== "owner") {
    return {
      ok: false,
      response: jsonError(403, "FORBIDDEN_ROLE", "オーナーのみ実行できます。"),
    };
  }

  return { ok: true, actorUserId, actorRawUserId };
}

// POST /api/workspaces/:id/invites/resend
// body: { inviteId: number }
export async function POST(request, { params }) {
  try {
    const workspaceId = parseWorkspaceIdParam(params);
    if (!workspaceId) {
      return jsonError(
        400,
        "INVALID_WORKSPACE_ID",
        "有効な workspace id が必要です。",
      );
    }

    const actor = await requireOwnerForWorkspace({ workspaceId });
    if (!actor.ok) return actor.response;

    const body = await request.json().catch(() => ({}));
    const inviteId = Number(body?.inviteId);

    if (!Number.isFinite(inviteId) || inviteId <= 0) {
      return jsonError(400, "INVALID_INVITE_ID", "inviteId が必要です。");
    }

    const inviteRows = await sql(
      `SELECT id, workspace_id, role, token, invitee_email, accepted_at
       FROM workspace_invites
       WHERE id = $1
       LIMIT 1`,
      [inviteId],
    );

    if (!inviteRows.length) {
      return jsonError(404, "INVITE_NOT_FOUND", "招待が見つかりません。");
    }

    const inv = inviteRows[0];

    if (Number(inv.workspace_id) !== Number(workspaceId)) {
      return jsonError(
        403,
        "FORBIDDEN_INVITE",
        "この招待にアクセスできません。",
      );
    }

    if (inv.accepted_at) {
      return jsonError(
        409,
        "ALREADY_ACCEPTED",
        "この招待は既に受諾されています。",
      );
    }

    const currentToken = inv.token ? String(inv.token) : "";
    if (currentToken.startsWith("revoked:")) {
      return jsonError(
        410,
        "ALREADY_REVOKED",
        "この招待は既に取り消されています。",
      );
    }

    let baseUrl;
    try {
      baseUrl = getPublicBaseUrlFromRequest(request, { strict: true });
    } catch (baseErr) {
      console.error("invites/resend: public base URL unavailable", baseErr);
      return jsonError(
        500,
        "PUBLIC_BASE_URL_UNAVAILABLE",
        "公開URLの設定を確認してください。",
      );
    }

    const newToken = randomUUID();

    const updatedRows = await sql(
      `UPDATE workspace_invites
       SET token = $2
       WHERE id = $1
       RETURNING id, token, invitee_email`,
      [inviteId, newToken],
    );

    const updated = updatedRows?.[0] || null;

    const inviteUrl = `${baseUrl}/invite/${encodeURIComponent(newToken)}`;

    // Best-effort: inviter email
    let inviterEmail = "";
    if (actor.actorRawUserId != null) {
      try {
        const userRows = await sql(
          `SELECT email FROM auth_users WHERE id = $1 LIMIT 1`,
          [Number(actor.actorRawUserId)],
        );
        inviterEmail = userRows?.[0]?.email ? String(userRows[0].email) : "";
      } catch (e) {
        console.error("invites/resend: failed to fetch inviter email", e);
        inviterEmail = "";
      }
    }

    // Best-effort: workspace name
    let workspaceName = "";
    try {
      const wsRows = await sql(
        `SELECT name FROM workspaces WHERE id = $1 LIMIT 1`,
        [Number(workspaceId)],
      );
      workspaceName = wsRows?.[0]?.name ? String(wsRows[0].name) : "";
    } catch (e) {
      console.error("invites/resend: failed to fetch workspace name", e);
      workspaceName = "";
    }

    // Email sending:
    // - If invitee_email is missing, treat as link-only invite => emailSent:null
    let emailSent = null;
    let emailError = null;

    const toEmail = updated?.invitee_email ? String(updated.invitee_email) : "";

    if (toEmail) {
      const sendResult = await sendWorkspaceInviteEmail({
        request,
        toEmail,
        inviterEmail,
        workspaceName,
        inviteUrl,
      });

      emailSent = Boolean(sendResult?.sent);

      if (!sendResult?.ok) {
        emailError = {
          code: sendResult?.reason || "send_failed",
          message: sendResult?.message || "メール送信に失敗しました",
        };
      }
    }

    return Response.json({
      success: true,
      data: {
        inviteId: Number(inviteId),
        inviteUrl,
        emailSent,
        ...(emailError ? { emailError } : {}),
      },
    });
  } catch (error) {
    console.error("POST /api/workspaces/[id]/invites/resend error:", error);
    return jsonError(
      500,
      "INVITE_RESEND_FAILED",
      error?.message || "招待の再送に失敗しました。",
    );
  }
}
