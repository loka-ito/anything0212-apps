import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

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

export async function GET(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;

    if (ctx.role !== "owner") {
      return jsonError(403, "FORBIDDEN", "オーナーのみメンバー管理できます。");
    }

    const workspaceId = Number(ctx.workspaceId);

    const wsRows = await sql(
      `SELECT id, name
       FROM workspaces
       WHERE id = $1
       LIMIT 1`,
      [workspaceId],
    );

    const ws = wsRows?.[0] || null;

    const rows = await sql(
      `SELECT
         wm.user_id,
         wm.role,
         wm.created_at,
         au.email,
         au.name
       FROM workspace_members wm
       LEFT JOIN auth_users au ON au.id::text = wm.user_id
       WHERE wm.workspace_id = $1
       ORDER BY
         CASE WHEN wm.role = 'owner' THEN 0 ELSE 1 END,
         wm.created_at ASC`,
      [workspaceId],
    );

    const members = (rows || []).map((r) => ({
      userId: r?.user_id != null ? String(r.user_id) : null,
      role: r?.role ? String(r.role) : null,
      email: r?.email ? String(r.email) : null,
      name: r?.name ? String(r.name) : null,
      joinedAt: r?.created_at ? new Date(r.created_at).toISOString() : null,
    }));

    return Response.json({
      success: true,
      data: {
        workspaceId,
        workspaceName: ws?.name ? String(ws.name) : null,
        members,
      },
    });
  } catch (e) {
    console.error("GET /api/workspaces/members error:", e);
    return jsonError(
      500,
      "MEMBERS_LIST_FAILED",
      e?.message || "メンバー情報の取得に失敗しました。",
    );
  }
}
