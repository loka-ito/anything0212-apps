import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// DELETE getToken/isOwnerUserId/assertOwner

export async function GET(request) {
  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;
  const workspaceId = ctx.workspaceId;

  try {
    const rows = await sql(
      `SELECT fetch_status, COUNT(*)::bigint AS count
       FROM creators
       WHERE workspace_id = $1
         AND platform = 'instagram'
         AND fetch_status IS NOT NULL
       GROUP BY fetch_status`,
      [workspaceId],
    );

    const mapped = {
      queued: 0,
      fetching: 0,
      success: 0,
      failed: 0,
      unknown: 0,
    };

    for (const r of rows) {
      const k = String(r.fetch_status || "").toLowerCase();
      const n = Number(r.count || 0);
      if (k === "queued") mapped.queued = n;
      else if (k === "fetching") mapped.fetching = n;
      else if (k === "success") mapped.success = n;
      else if (k === "failed") mapped.failed = n;
      else mapped.unknown += n;
    }

    const stale = await sql(
      `SELECT COUNT(*)::bigint AS count
       FROM creators
       WHERE workspace_id = $1
         AND platform = 'instagram'
         AND fetch_status = 'fetching'
         AND fetch_started_at IS NOT NULL
         AND fetch_started_at < now() - interval '15 minutes'`,
      [workspaceId],
    );

    return Response.json({
      success: true,
      data: {
        ...mapped,
        staleFetching: Number(stale?.[0]?.count || 0),
      },
    });
  } catch (error) {
    console.error("GET /api/creators/fetch-progress error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "FETCH_PROGRESS_FAILED",
          message: error?.message || "進捗の取得に失敗しました",
        },
      },
      { status: 500 },
    );
  }
}
