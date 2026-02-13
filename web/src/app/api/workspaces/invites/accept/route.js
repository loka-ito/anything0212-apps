import sql from "@/app/api/utils/sql";
import { auth } from "@/auth";
import { requireEmailVerified } from "../../../utils/emailVerifiedGuard.js";
import { logError, logInfo, logWarn } from "@/app/api/utils/opsLogger";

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

function normalizeEmail(v) {
  if (!v) return null;
  const s = String(v).trim().toLowerCase();
  return s || null;
}

// POST /api/workspaces/invites/accept
// body: { token: string }
// IMPORTANT:
// - workspace未確定の入口なので requireWorkspaceContext は使わない
// - tokenからworkspace_idを特定 → workspace_membersを作る
export async function POST(request) {
  logInfo("invite_accept_hit", {
    method: request?.method,
    url: request?.url,
  });

  try {
    // 1) auth() session
    const session = await auth();
    const actorUserId = session?.user?.id ? String(session.user.id) : null;
    const actorRawUserId = session?.user?.id ?? null;
    const actorEmail = normalizeEmail(session?.user?.email);

    if (!actorUserId) {
      return jsonError(401, "UNAUTHORIZED", "ログインが必要です。");
    }

    // body
    const body = await request.json().catch(() => ({}));
    const token = typeof body?.token === "string" ? body.token.trim() : "";

    if (!token) {
      return jsonError(400, "INVALID_TOKEN", "招待トークンが必要です。");
    }

    // 2) invite token verification
    const inviteRows = await sql(
      `SELECT id, workspace_id, role, token, invitee_email, expires_at, accepted_at, accepted_by_user_id
       FROM workspace_invites
       WHERE token = $1
       LIMIT 1`,
      [token],
    );

    if (!inviteRows.length) {
      logWarn("invite_accept_not_found", {
        tokenPresent: Boolean(token),
        actorUserId,
      });
      return jsonError(404, "INVITE_NOT_FOUND", "招待が見つかりません。");
    }

    const inv = inviteRows[0];

    if (inv.expires_at && new Date(inv.expires_at).getTime() < Date.now()) {
      logWarn("invite_accept_expired", {
        inviteId: Number(inv.id),
        workspaceId: Number(inv.workspace_id),
        actorUserId,
      });
      return jsonError(410, "INVITE_EXPIRED", "招待の有効期限が切れています。");
    }

    // optional: email-bound invites
    // - inviteeEmail がある場合: email所有が確認できる前提なので、
    //   まず session.user.email と一致することを確認し、accept成功時に emailVerified を立てる
    // - inviteeEmail がない場合: 従来通り emailVerified を要求する
    const inviteeEmail = normalizeEmail(inv.invitee_email);

    if (inviteeEmail) {
      if (!actorEmail) {
        logWarn("invite_accept_email_missing", {
          inviteId: Number(inv.id),
          workspaceId: Number(inv.workspace_id),
          actorUserId,
        });
        return jsonError(
          403,
          "INVITE_EMAIL_MISMATCH",
          "この招待リンクは別のメールアドレス宛です。",
        );
      }

      if (inviteeEmail !== actorEmail) {
        logWarn("invite_accept_email_mismatch", {
          inviteId: Number(inv.id),
          workspaceId: Number(inv.workspace_id),
          actorUserId,
        });
        return jsonError(
          403,
          "INVITE_EMAIL_MISMATCH",
          "この招待リンクは別のメールアドレス宛です。",
        );
      }
    } else {
      // ✅ Email not verified: block all write actions (invite accept also writes).
      const verified = await requireEmailVerified({
        rawUserId: actorRawUserId,
        reason: "invite_accept",
      });
      if (!verified.ok) {
        return verified.response;
      }
    }

    // Idempotency + safety:
    // - If already accepted by the same user => treat as success (alreadyAccepted:true)
    // - If already accepted by a different user => block
    const acceptedBy = inv.accepted_by_user_id
      ? String(inv.accepted_by_user_id)
      : null;
    const alreadyAccepted = Boolean(inv.accepted_at);

    if (alreadyAccepted && acceptedBy && acceptedBy !== actorUserId) {
      logWarn("invite_accept_already_used", {
        inviteId: Number(inv.id),
        workspaceId: Number(inv.workspace_id),
        actorUserId,
      });
      return jsonError(
        409,
        "INVITE_ALREADY_ACCEPTED",
        "この招待リンクはすでに別ユーザーにより受諾されています。",
      );
    }

    const workspaceId = Number(inv.workspace_id);
    if (!Number.isFinite(workspaceId) || workspaceId <= 0) {
      return jsonError(
        500,
        "INVITE_INVALID",
        "招待のworkspace情報が不正です。",
      );
    }

    const roleRaw = inv.role ? String(inv.role) : "member";
    const role =
      roleRaw === "owner" || roleRaw === "member" ? roleRaw : "member";

    const actorRawUserIdNum = Number(actorRawUserId);
    const shouldAutoVerifyEmail = Boolean(
      inviteeEmail &&
        Number.isFinite(actorRawUserIdNum) &&
        actorRawUserIdNum > 0,
    );

    // 3) (optional) set emailVerified when invite is email-bound and matches
    // 4) INSERT workspace_members
    // 5) UPDATE invite accepted state (or keep existing)
    await sql.transaction((txn) => {
      const queries = [];

      if (shouldAutoVerifyEmail) {
        queries.push(
          txn(
            `UPDATE auth_users
             SET "emailVerified" = COALESCE("emailVerified", now())
             WHERE id = $1`,
            [actorRawUserIdNum],
          ),
        );
      }

      queries.push(
        txn(
          `INSERT INTO workspace_members (workspace_id, user_id, role)
           VALUES ($1, $2, $3)
           ON CONFLICT (workspace_id, user_id) DO NOTHING`,
          [workspaceId, actorUserId, role],
        ),
      );

      queries.push(
        txn(
          `UPDATE workspace_invites
           SET accepted_at = COALESCE(accepted_at, now()),
               accepted_by_user_id = COALESCE(accepted_by_user_id, $2)
           WHERE token = $1`,
          [token, actorUserId],
        ),
      );

      return queries;
    });

    // Load workspace info for client
    const wsRows = await sql(
      `SELECT id, name, system_key
       FROM workspaces
       WHERE id = $1
       LIMIT 1`,
      [workspaceId],
    );

    const ws = wsRows?.[0] || null;

    logInfo("invite_accept_succeeded", {
      inviteId: Number(inv.id),
      workspaceId,
      actorUserId,
      alreadyAccepted,
      role,
    });

    // 6) always return JSON
    return Response.json({
      success: true,
      data: {
        alreadyAccepted,
        workspace: ws
          ? {
              id: ws.id,
              name: ws.name,
              systemKey: ws.system_key || null,
            }
          : { id: workspaceId, name: null, systemKey: null },
        membership: {
          workspaceId,
          userId: actorUserId,
          role,
        },
      },
    });
  } catch (error) {
    logError(
      "invite_accept_failed",
      {
        method: request?.method,
        url: request?.url,
      },
      error,
    );

    return jsonError(
      500,
      "INVITE_ACCEPT_FAILED",
      error?.message || "招待の受諾に失敗しました。",
    );
  }
}
