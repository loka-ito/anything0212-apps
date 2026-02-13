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
  const idRaw = params?.id;
  const id = Number(idRaw);
  if (!idRaw || Number.isNaN(id) || id <= 0) return null;
  return Math.floor(id);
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
        "このworkspaceに招待を作成できません。",
      ),
    };
  }

  const role = rows?.[0]?.role ? String(rows[0].role) : null;
  if (role !== "owner") {
    return {
      ok: false,
      response: jsonError(403, "FORBIDDEN", "オーナーのみ招待を作成できます。"),
    };
  }

  return { ok: true, actorUserId, actorRawUserId };
}

// POST /api/workspaces/:id/invites
// body: { role?: 'owner'|'member', inviteeEmail?: string }
export async function POST(request, { params }) {
  try {
    const paramWorkspaceId = parseWorkspaceIdParam(params);

    if (!paramWorkspaceId) {
      return jsonError(
        400,
        "INVALID_WORKSPACE_ID",
        "有効なworkspace idが必要です。",
      );
    }

    const actor = await requireOwnerForWorkspace({
      workspaceId: paramWorkspaceId,
    });
    if (!actor.ok) return actor.response;

    const workspaceId = paramWorkspaceId;

    const body = await request.json().catch(() => ({}));

    const roleRaw = typeof body?.role === "string" ? body.role.trim() : "";
    const role =
      roleRaw === "owner" || roleRaw === "member" ? roleRaw : "member";

    const inviteeEmailRaw =
      typeof body?.inviteeEmail === "string" ? body.inviteeEmail.trim() : "";
    const inviteeEmail = inviteeEmailRaw || null;

    let baseUrl;
    try {
      baseUrl = getPublicBaseUrlFromRequest(request, { strict: true });
    } catch (baseErr) {
      console.error("invites: public base URL unavailable", baseErr);
      return jsonError(
        500,
        "PUBLIC_BASE_URL_UNAVAILABLE",
        "公開URLの設定を確認してください。",
      );
    }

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
        console.error("invites: failed to fetch inviter email", e);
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
      console.error("invites: failed to fetch workspace name", e);
      workspaceName = "";
    }

    // IMPORTANT:
    // - If the same email is already invited (pending), treat it as re-invite.
    // - Token rotation is done by replacing the token in the SAME row.
    //   Old token becomes invalid because it no longer exists in DB.
    let invite = null;

    if (inviteeEmail) {
      const existingRows = await sql(
        `SELECT id
         FROM workspace_invites
         WHERE workspace_id = $1
           AND invitee_email = $2
           AND accepted_at IS NULL
           AND token NOT LIKE 'revoked:%'
         ORDER BY created_at DESC
         LIMIT 1`,
        [Number(workspaceId), inviteeEmail],
      );

      if (existingRows.length) {
        const existingId = Number(existingRows[0].id);
        const newToken = randomUUID();

        const updatedRows = await sql(
          `UPDATE workspace_invites
           SET token = $2,
               role = $3,
               invited_by_user_id = COALESCE(invited_by_user_id, $4)
           WHERE id = $1
           RETURNING id, workspace_id, role, token, invitee_email, invited_by_user_id, expires_at, accepted_at, created_at`,
          [existingId, newToken, role, actor.actorUserId],
        );

        const inv = updatedRows?.[0] || null;
        if (inv) {
          invite = {
            id: Number(inv.id),
            workspaceId: Number(inv.workspace_id),
            role: inv.role,
            token: inv.token,
            inviteeEmail: inv.invitee_email || null,
            invitedByUserId: inv.invited_by_user_id || null,
            expiresAt: inv.expires_at || null,
            acceptedAt: inv.accepted_at || null,
            createdAt: inv.created_at,
          };
        }
      }
    }

    if (!invite) {
      const token = randomUUID();

      const insertedRows = await sql(
        `INSERT INTO workspace_invites (workspace_id, role, token, invitee_email, invited_by_user_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, workspace_id, role, token, invitee_email, invited_by_user_id, expires_at, accepted_at, created_at`,
        [
          Number(workspaceId),
          role,
          token,
          inviteeEmail,
          actor.actorUserId ? String(actor.actorUserId) : null,
        ],
      );

      const inv = insertedRows?.[0];
      invite = {
        id: Number(inv.id),
        workspaceId: Number(inv.workspace_id),
        role: inv.role,
        token: inv.token,
        inviteeEmail: inv.invitee_email || null,
        invitedByUserId: inv.invited_by_user_id || null,
        expiresAt: inv.expires_at || null,
        acceptedAt: inv.accepted_at || null,
        createdAt: inv.created_at,
      };
    }

    // Build inviteUrl (one place only) using shared helper
    const inviteUrl = `${baseUrl}/invite/${encodeURIComponent(invite.token)}`;

    // IMPORTANT:
    // - inviteeEmail が空の場合は "メール送信を試みていない" ので emailSent は null
    // - inviteeEmail がある場合のみ true/false を返す
    let emailSent = null;
    let emailError = null;

    if (inviteeEmail) {
      const sendResult = await sendWorkspaceInviteEmail({
        request,
        toEmail: inviteeEmail,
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

    return Response.json(
      {
        success: true,
        data: {
          invite,
          inviteUrl,
          emailSent, // null when not attempted
          ...(emailError ? { emailError } : {}),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("POST /api/workspaces/[id]/invites error:", error);
    return jsonError(
      500,
      "WORKSPACE_INVITE_CREATE_FAILED",
      error?.message || "招待の作成に失敗しました。",
    );
  }
}
