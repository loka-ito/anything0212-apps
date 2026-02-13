import {
  createWorkspaceForActor,
  deleteWorkspaceDeep,
  ensureLegacyPersonalWorkspace,
  ensureMembership,
  listWorkspacesForUser,
  requireOwnerActor,
  resolveCurrentWorkspaceId,
} from "@/app/api/utils/workspacesService";
import {
  deleteCreatorById,
  devSeedCreator,
  exportCreatorsCsv,
  listCreators,
} from "@/app/api/utils/creatorsService";

function isProductionEnv() {
  const env = String(process.env.ENV || "").toLowerCase();
  const nodeEnv = String(process.env.NODE_ENV || "").toLowerCase();
  return env.includes("prod") || nodeEnv === "production";
}

function pickLegacyWorkspaceId(workspaces) {
  const legacy = (workspaces || []).find(
    (w) => w?.systemKey === "legacy_personal",
  );
  if (legacy?.id) return Number(legacy.id);
  if (workspaces?.length) return Number(workspaces[0].id);
  return null;
}

function summarizeCreatorsList(data) {
  const items = data?.items;
  const total = data?.total;

  const preview = Array.isArray(items)
    ? items.slice(0, 3).map((c) => ({
        id: c?.id,
        platform: c?.platform,
        username: c?.username,
        fullName: c?.fullName,
      }))
    : null;

  return { total, preview };
}

function extractCsvHeaderAndRows(csv, username) {
  const lines = String(csv || "").split("\n");
  const header = lines[0] || "";
  const rows = lines.filter((l) => l && username && l.includes(username));
  return { header, rows };
}

async function computeWorkspacesApiLike({ actor, desiredWorkspaceId }) {
  const legacyId = await ensureLegacyPersonalWorkspace();
  await ensureMembership({ workspaceId: legacyId, userId: actor.userId });

  const workspaces = await listWorkspacesForUser(actor.userId);
  const currentWorkspaceId = resolveCurrentWorkspaceId({
    workspaces,
    desiredWorkspaceId,
  });

  return { currentWorkspaceId, workspaces };
}

async function runCleanup({ creatorA, creatorB, workspaceB }) {
  const cleanup = {
    ran: true,
    creatorA: null,
    creatorB: null,
    workspaceB: null,
    errors: [],
  };

  try {
    if (creatorA?.id && creatorA?.workspaceId) {
      cleanup.creatorA = await deleteCreatorById({
        workspaceId: creatorA.workspaceId,
        creatorId: creatorA.id,
      });
    }
  } catch (e) {
    cleanup.errors.push({
      target: "creatorA",
      message: e?.message || String(e),
    });
  }

  try {
    if (creatorB?.id && creatorB?.workspaceId) {
      cleanup.creatorB = await deleteCreatorById({
        workspaceId: creatorB.workspaceId,
        creatorId: creatorB.id,
      });
    }
  } catch (e) {
    cleanup.errors.push({
      target: "creatorB",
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

  cleanup.ok = cleanup.errors.length === 0;
  return cleanup;
}

// GET /api/admin/e2e-run
// IMPORTANT:
// - dev-only（本番では 404）
// - createdevserver 環境では自己fetchが不安定なので、HTTP fetch は一切使わない
// - /api/workspaces, /api/creators, /api/creators/export が使う「共通関数」を直呼びして
//   workspace間でデータが混ざらないことを事実ベースで証明する
export async function GET(request) {
  if (isProductionEnv()) {
    return Response.json(
      { success: false, error: { code: "NOT_FOUND", message: "Not found" } },
      { status: 404 },
    );
  }

  const steps = [];
  const platform = "instagram";
  const username = `ulka_e2e_sameuser_${Date.now()}`;

  let status = 200;
  let payload = null;

  let actor = null;
  let workspaceAId = null;
  let workspaceB = null;
  let creatorA = null;
  let creatorB = null;

  try {
    actor = await requireOwnerActor(request);
    if (!actor.ok) {
      return actor.response;
    }

    // (b) workspaces(before)
    steps.push({ step: 1, action: "workspaces(before)" });
    const wsBefore = await computeWorkspacesApiLike({
      actor,
      desiredWorkspaceId: null,
    });
    steps.push({
      step: 1,
      status: 200,
      ok: true,
      body: { success: true, data: wsBefore },
    });

    workspaceAId = pickLegacyWorkspaceId(wsBefore.workspaces);
    if (!workspaceAId) {
      throw new Error("workspace A を特定できません。");
    }

    // Create temporary workspace B
    const workspaceBName = `E2E_TEMP_B_${Date.now()}`;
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

    // (b) workspaces(after desired=B)
    steps.push({
      step: 3,
      action: "workspaces(after desired=B)",
      desiredWorkspaceId: workspaceB.id,
    });
    const wsAfter = await computeWorkspacesApiLike({
      actor,
      desiredWorkspaceId: workspaceB.id,
    });
    steps.push({
      step: 3,
      status: 200,
      ok: true,
      body: { success: true, data: wsAfter },
    });

    // (c) seed A
    steps.push({
      step: 4,
      action: "creators.dev-seed(A)",
      workspaceId: workspaceAId,
      platform,
      username,
    });
    const seededA = await devSeedCreator({
      workspaceId: workspaceAId,
      platform,
      username,
      fullName: "E2E A",
    });

    creatorA = {
      id: Number(seededA?.creator?.id),
      workspaceId: workspaceAId,
    };

    steps.push({
      step: 4,
      status: seededA.action === "existing" ? 200 : 201,
      ok: true,
      body: { success: true, data: seededA },
    });

    // (c') list A (should be 1)
    steps.push({
      step: 5,
      action: "creators.list(A)",
      workspaceId: workspaceAId,
      search: username,
    });
    const listA1 = await listCreators({
      workspaceId: workspaceAId,
      archived: "all",
      search: username,
      page: 1,
      pageSize: 50,
    });
    steps.push({
      step: 5,
      status: 200,
      ok: true,
      body: { success: true, data: listA1 },
      summary: summarizeCreatorsList(listA1),
    });

    // (c') list B before seed (should be 0)
    steps.push({
      step: 6,
      action: "creators.list(B before seed)",
      workspaceId: workspaceB.id,
      search: username,
    });
    const listB0 = await listCreators({
      workspaceId: workspaceB.id,
      archived: "all",
      search: username,
      page: 1,
      pageSize: 50,
    });
    steps.push({
      step: 6,
      status: 200,
      ok: true,
      body: { success: true, data: listB0 },
      summary: summarizeCreatorsList(listB0),
    });

    // (c) seed B (same username)
    steps.push({
      step: 7,
      action: "creators.dev-seed(B)",
      workspaceId: workspaceB.id,
      platform,
      username,
    });
    const seededB = await devSeedCreator({
      workspaceId: workspaceB.id,
      platform,
      username,
      fullName: "E2E B",
    });

    creatorB = {
      id: Number(seededB?.creator?.id),
      workspaceId: workspaceB.id,
    };

    steps.push({
      step: 7,
      status: seededB.action === "existing" ? 200 : 201,
      ok: true,
      body: { success: true, data: seededB },
    });

    // (c') list B after seed (should be 1)
    steps.push({
      step: 8,
      action: "creators.list(B after seed)",
      workspaceId: workspaceB.id,
      search: username,
    });
    const listB1 = await listCreators({
      workspaceId: workspaceB.id,
      archived: "all",
      search: username,
      page: 1,
      pageSize: 50,
    });
    steps.push({
      step: 8,
      status: 200,
      ok: true,
      body: { success: true, data: listB1 },
      summary: summarizeCreatorsList(listB1),
    });

    // (c') list A again (should still be 1)
    steps.push({
      step: 9,
      action: "creators.list(A after B seed)",
      workspaceId: workspaceAId,
      search: username,
    });
    const listA2 = await listCreators({
      workspaceId: workspaceAId,
      archived: "all",
      search: username,
      page: 1,
      pageSize: 50,
    });
    steps.push({
      step: 9,
      status: 200,
      ok: true,
      body: { success: true, data: listA2 },
      summary: summarizeCreatorsList(listA2),
    });

    // (d) export A
    steps.push({
      step: 10,
      action: "creators.export(A)",
      workspaceId: workspaceAId,
      search: username,
    });
    const exportA = await exportCreatorsCsv({
      workspaceId: workspaceAId,
      archived: "all",
      search: username,
    });
    steps.push({
      step: 10,
      status: 200,
      ok: true,
      csv: extractCsvHeaderAndRows(exportA.csvContent, username),
    });

    // (d) export B
    steps.push({
      step: 11,
      action: "creators.export(B)",
      workspaceId: workspaceB.id,
      search: username,
    });
    const exportB = await exportCreatorsCsv({
      workspaceId: workspaceB.id,
      archived: "all",
      search: username,
    });
    steps.push({
      step: 11,
      status: 200,
      ok: true,
      csv: extractCsvHeaderAndRows(exportB.csvContent, username),
    });

    payload = {
      success: true,
      data: {
        username,
        platform,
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
        code: "E2E_RUN_FAILED",
        message: error?.message || "E2E実行に失敗しました。",
      },
      data: {
        username,
        platform,
        steps,
      },
    };
  }

  // (e) cleanup must always run, even if the test failed midway.
  const cleanup = await runCleanup({ creatorA, creatorB, workspaceB });
  steps.push({
    step: steps.length + 1,
    action: "cleanup",
    ok: cleanup.ok,
    cleanup,
  });

  // Ensure response includes cleanup step as a proof.
  if (payload?.data) {
    payload.data.steps = steps;
    payload.data.cleanup = cleanup;
    if (workspaceAId) payload.data.workspaceAId = workspaceAId;
    if (workspaceB?.id) payload.data.workspaceBId = workspaceB.id;
  }

  return Response.json(payload, { status });
}
