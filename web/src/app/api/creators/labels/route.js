import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// GET /api/creators/labels
// workspace内の creators.labels から候補ラベル一覧を返す
export async function GET(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;

    const workspaceId = ctx.workspaceId;

    const rows = await sql(
      `SELECT DISTINCT TRIM(l.label) AS label
       FROM creators c
       CROSS JOIN LATERAL unnest(c.labels) AS l(label)
       WHERE c.workspace_id = $1
         AND (c.fetch_status IS NULL OR c.fetch_status = 'succeeded')
         AND l.label IS NOT NULL
         AND TRIM(l.label) <> ''
       ORDER BY label ASC
       LIMIT 1000`,
      [workspaceId],
    );

    const labels = (rows || [])
      .map((r) => String(r?.label || "").trim())
      .filter(Boolean);

    return Response.json({
      success: true,
      data: {
        labels,
      },
    });
  } catch (error) {
    console.error("GET /api/creators/labels error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_LABELS_LIST_FAILED",
          message: error?.message || "ラベル一覧の取得に失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
