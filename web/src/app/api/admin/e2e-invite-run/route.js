import sql from "@/app/api/utils/sql";
import { randomUUID } from "crypto";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import {
  acceptWorkspaceInvite,
  createWorkspaceForActor,
  createWorkspaceInvite,
  deleteWorkspaceDeep,
  ensureLegacyPersonalWorkspace,
  ensureMembership,
  getWorkspacesApiData,
  requireOwnerActor,
} from "@/app/api/utils/workspacesService";

function isProductionEnv() {
  const env = String(process.env.ENV || "").toLowerCase();
  const nodeEnv = String(process.env.NODE_ENV || "").toLowerCase();
  return env.includes("prod") || nodeEnv === "production";
}

function buildRequestLikeWithWorkspaceHeader(
  originalRequest,
  desiredWorkspaceId,
) {
  const headers = new Headers(originalRequest?.headers || undefined);
  if (desiredWorkspaceId === null || desiredWorkspaceId === undefined) {
    headers.delete("x-workspace-id");
  } else {
    headers.set("x-workspace-id", String(desiredWorkspaceId));
  }

  // getToken() is called by requireWorkspaceContext; it expects a Request.
  // Using originalRequest.url is fine; we are not doing any self-fetch here.
  return new Request(originalRequest.url, { headers });
}

function pickLegacyWorkspaceId(workspaces) {
  const legacy = (workspaces || []).find(
    (w) => w?.systemKey === "legacy_personal",
  );
  if (legacy?.id) return Number(legacy.id);
  if (workspaces?.length) return Number(workspaces[0].id);
  return null;
}

async function computeWorkspacesApiLike({
  request,
  actor,
  desiredWorkspaceId,
}) {
  const reqLike = buildRequestLikeWithWorkspaceHeader(
    request,
    desiredWorkspaceId,
  );
  const data = await getWorkspacesApiData({ request: reqLike, actor });
  return { success: true, data };
}

async function runCleanup({
  workspaceB,
  inviteId,
  actorUserId,
  actorRawUserId,
}) {
  const cleanup = {
    ran: true,
    invite: null,
    workspaceBMembership: null,
    workspaceB: null,
    postCheck: null,
    errors: [],
  };

  try {
    if (inviteId) {
      const id = Number(inviteId);
      const rows = await sql(
        `DELETE FROM workspace_invites WHERE id = $1 RETURNING id`,
        [id],
      );
      cleanup.invite = {
        ok: true,
        deletedCount: Array.isArray(rows) ? rows.length : 0,
      };
    }
  } catch (e) {
    cleanup.errors.push({ target: "invite", message: e?.message || String(e) });
  }

  // Best-effort: delete ONLY the membership row for (workspaceB.id, actorUserId)
  // This must be limited to the one row created/used by this run.
  try {
    if (workspaceB?.id && actorUserId) {
      const rows = await sql(
        `DELETE FROM workspace_members
         WHERE workspace_id = $1 AND user_id = $2
         RETURNING id, workspace_id, user_id`,
        [Number(workspaceB.id), String(actorUserId)],
      );

      cleanup.workspaceBMembership = {
        ok: true,
        workspaceId: Number(workspaceB.id),
        userId: String(actorUserId),
        deletedCount: Array.isArray(rows) ? rows.length : 0,
      };
    }
  } catch (e) {
    cleanup.errors.push({
      target: "workspaceB_membership",
      message: e?.message || String(e),
    });
  }

  try {
    if (workspaceB?.id) {
      cleanup.workspaceB = await deleteWorkspaceDeep({
        workspaceId: workspaceB.id,
        workspaceName: workspaceB.name,
      });
    }
  } catch (e) {
    cleanup.errors.push({
      target: "workspaceB",
      message: e?.message || String(e),
    });
  }

  // Post-check evidence (even if deleteWorkspaceDeep counts are 0)
  try {
    if (workspaceB?.id) {
      const wid = Number(workspaceB.id);
      const remainingMembers = await sql(
        `SELECT COUNT(*)::int AS count FROM workspace_members WHERE workspace_id = $1`,
        [wid],
      );
      const remainingWorkspaces = await sql(
        `SELECT COUNT(*)::int AS count FROM workspaces WHERE id = $1`,
        [wid],
      );

      cleanup.postCheck = {
        workspaceId: wid,
        workspaceMembersRemaining:
          remainingMembers?.[0]?.count !== undefined
            ? Number(remainingMembers[0].count)
            : null,
        workspaceExists:
          remainingWorkspaces?.[0]?.count !== undefined
            ? Number(remainingWorkspaces[0].count) === 1
            : null,
      };
    }
  } catch (e) {
    cleanup.errors.push({
      target: "postCheck",
      message: e?.message || String(e),
    });
  }

  cleanup.ok = cleanup.errors.length === 0;
  cleanup.actor = {
    userId: actorUserId || null,
    rawUserId: actorRawUserId || null,
  };

  return cleanup;
}

// GET /api/admin/e2e-invite-run
// IMPORTANT:
// - dev-only（本番では 404）
// - createdevserver 環境では自己fetchが不安定なので、HTTP fetch は一切使わない
// - 招待の「発行→受諾→/api/workspaces反映→desired(x-workspace-id)追従」を
//   steps[] に事実として残す（提出物用）
export async function GET(request) {
  if (isProductionEnv()) {
    return Response.json(
      { success: false, error: { code: "NOT_FOUND", message: "Not found" } },
      { status: 404 },
    );
  }

  const steps = [];
  const token = randomUUID();

  let status = 200;
  let payload = null;

  let actor = null;
  let workspaceAId = null;
  let workspaceB = null;
  let invite = null;

  try {
    actor = await requireOwnerActor(request);
    if (!actor.ok) {
      return actor.response;
    }

    // Ensure legacy exists + membership exists for actor (stabilize)
    const legacyId = await ensureLegacyPersonalWorkspace();
    await ensureMembership({ workspaceId: legacyId, userId: actor.userId });

    // (b) workspaces(before)
    steps.push({ step: 1, action: "workspaces(before)" });
    const wsBefore = await computeWorkspacesApiLike({
      request,
      actor,
      desiredWorkspaceId: null,
    });
    steps.push({ step: 1, status: 200, ok: true, body: wsBefore });

    workspaceAId = pickLegacyWorkspaceId(wsBefore.data.workspaces);
    if (!workspaceAId) {
      throw new Error("workspace A を特定できません。");
    }

    // Create temporary workspace B (invite target)
    const workspaceBName = `E2E_INVITE_B_${Date.now()}`;
    steps.push({
      step: 2,
      action: "workspaces.create(B)",
      name: workspaceBName,
    });

    const created = await createWorkspaceForActor({
      name: workspaceBName,
      actor,
    });
    if (!created.ok) {
      throw new Error("workspace B 作成に失敗しました。");
    }

    workspaceB = {
      id: Number(created.workspace.id),
      name: created.workspace.name,
    };

    steps.push({
      step: 2,
      status: 201,
      ok: true,
      body: { success: true, data: { workspace: created.workspace } },
    });

    // (b) workspaces(after create)
    steps.push({
      step: 3,
      action: "workspaces(after create B)",
      note: "作成直後は（作成者なので）Bがworkspaces[]に見えるのが正常",
    });
    const wsAfterCreate = await computeWorkspacesApiLike({
      request,
      actor,
      desiredWorkspaceId: null,
    });
    steps.push({ step: 3, status: 200, ok: true, body: wsAfterCreate });

    // Create invite for B using same validation path as real API (requireWorkspaceContext)
    steps.push({
      step: 4,
      action: "invites.create(B) (via requireWorkspaceContext validation)",
      workspaceId: workspaceB.id,
    });

    const reqForB = buildRequestLikeWithWorkspaceHeader(request, workspaceB.id);
    const ctx = await requireWorkspaceContext(reqForB);
    if (!ctx.ok) {
      throw new Error("requireWorkspaceContext failed when creating invite");
    }

    steps.push({
      step: 4,
      status: 200,
      ok: true,
      ctx: {
        workspaceId: ctx.workspaceId,
        userId: ctx.userId,
        wasFallback: ctx.wasFallback || false,
        requestedWorkspaceId: ctx.requestedWorkspaceId || null,
      },
    });

    invite = await createWorkspaceInvite({
      workspaceId: workspaceB.id,
      role: "member",
      token,
      inviteeEmail: null,
      invitedByUserId: actor.rawUserId ? String(actor.rawUserId) : null,
    });

    steps.push({
      step: 5,
      action: "invites.created",
      status: 201,
      ok: true,
      body: { success: true, data: { invite } },
    });

    // Simulate: invitee has not accepted yet (remove membership for actor so B disappears)
    // This lets us verify /api/workspaces reflects acceptance.
    // IMPORTANT: We must delete ONLY the single row for (workspaceB, actor.userId).
    steps.push({
      step: 6,
      action: "simulate invitee: remove membership for B (so B is not listed)",
      workspaceId: workspaceB.id,
      userId: actor.userId,
      note: "限定: このrunが作った workspaceB + actor.userId の1行のみ",
    });

    const beforeMembershipRows = await sql(
      `SELECT id, workspace_id, user_id, role
       FROM workspace_members
       WHERE workspace_id = $1 AND user_id = $2`,
      [workspaceB.id, actor.userId],
    );

    const removedRows = await sql(
      `DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2 RETURNING id`,
      [workspaceB.id, actor.userId],
    );

    const afterMembershipRows = await sql(
      `SELECT id, workspace_id, user_id, role
       FROM workspace_members
       WHERE workspace_id = $1 AND user_id = $2`,
      [workspaceB.id, actor.userId],
    );

    steps.push({
      step: 6,
      status: 200,
      ok: true,
      membershipRowTarget: {
        workspaceId: workspaceB.id,
        userId: actor.userId,
      },
      before: {
        count: Array.isArray(beforeMembershipRows)
          ? beforeMembershipRows.length
          : 0,
        rows: Array.isArray(beforeMembershipRows)
          ? beforeMembershipRows.map((r) => ({
              id: Number(r.id),
              workspaceId: Number(r.workspace_id),
              userId: String(r.user_id),
              role: String(r.role),
            }))
          : null,
      },
      removedMembershipCount: Array.isArray(removedRows)
        ? removedRows.length
        : 0,
      after: {
        count: Array.isArray(afterMembershipRows)
          ? afterMembershipRows.length
          : 0,
      },
    });

    // (b) workspaces(after membership removed, desired=B) => should fallback to legacy
    steps.push({
      step: 7,
      action: "workspaces(desired=B) before accept (should fallback to legacy)",
      desiredWorkspaceId: workspaceB.id,
    });
    const wsBeforeAccept = await computeWorkspacesApiLike({
      request,
      actor,
      desiredWorkspaceId: workspaceB.id,
    });
    steps.push({ step: 7, status: 200, ok: true, body: wsBeforeAccept });

    // Accept invite (workspace未確定入口; requireWorkspaceContextは使わない)
    steps.push({
      step: 8,
      action: "invites.accept (no requireWorkspaceContext)",
      token,
    });
    const accepted = await acceptWorkspaceInvite({
      token,
      actorUserId: actor.userId,
      actorRawUserId: actor.rawUserId ? String(actor.rawUserId) : null,
    });

    if (!accepted.ok) {
      throw new Error(accepted.message || "invite accept failed");
    }

    steps.push({
      step: 8,
      status: 200,
      ok: true,
      body: { success: true, data: accepted.data },
    });

    // (b) workspaces(after accept, desired=B) => currentWorkspaceId should become B
    steps.push({
      step: 9,
      action: "workspaces(desired=B) after accept (should select B)",
      desiredWorkspaceId: workspaceB.id,
    });
    const wsAfterAccept = await computeWorkspacesApiLike({
      request,
      actor,
      desiredWorkspaceId: workspaceB.id,
    });
    steps.push({ step: 9, status: 200, ok: true, body: wsAfterAccept });

    payload = {
      success: true,
      data: {
        token,
        workspaceAId,
        workspaceBId: workspaceB.id,
        steps,
      },
    };
  } catch (error) {
    status = 500;
    payload = {
      success: false,
      error: {
        code: "E2E_INVITE_RUN_FAILED",
        message: error?.message || "invite E2E 実行に失敗しました。",
      },
      data: {
        token,
        steps,
      },
    };
  }

  // (e) cleanup must always run.
  const cleanup = await runCleanup({
    workspaceB,
    inviteId: invite?.id,
    actorUserId: actor?.userId,
    actorRawUserId: actor?.rawUserId,
  });

  steps.push({
    step: steps.length + 1,
    action: "cleanup",
    ok: cleanup.ok,
    cleanup,
  });

  if (payload?.data) {
    payload.data.steps = steps;
    payload.data.cleanup = cleanup;
    if (workspaceAId) payload.data.workspaceAId = workspaceAId;
    if (workspaceB?.id) payload.data.workspaceBId = workspaceB.id;
  }

  return Response.json(payload, { status });
}
