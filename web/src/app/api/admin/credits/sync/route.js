import sql from "@/app/api/utils/sql";
import { requireAdmin } from "@/app/api/utils/adminGuard";
import { ensureWorkspaceCreditsFresh } from "@/app/api/utils/creditsPockets";

function normalizeWorkspaceId(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

// POST /api/admin/credits/sync
// Body:
// - workspaceId?: number (optional: if omitted, sync all workspaces)
export async function POST(request) {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  let body;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const workspaceId =
    body?.workspaceId != null ? normalizeWorkspaceId(body.workspaceId) : null;

  const targets = [];
  if (workspaceId) {
    targets.push(workspaceId);
  } else {
    const rows = await sql(`SELECT id FROM workspaces ORDER BY id ASC`);
    for (const r of rows || []) {
      const id = r?.id != null ? Number(r.id) : null;
      if (id && Number.isFinite(id)) targets.push(id);
    }
  }

  const results = [];

  for (const wid of targets) {
    try {
      await ensureWorkspaceCreditsFresh({ workspaceId: wid });
      results.push({ workspaceId: wid, ok: true });
    } catch (e) {
      console.error("admin credits sync failed", { workspaceId: wid, e });
      results.push({
        workspaceId: wid,
        ok: false,
        error: e?.message || String(e),
      });
    }
  }

  return Response.json({
    success: true,
    data: {
      count: results.length,
      results,
    },
  });
}
