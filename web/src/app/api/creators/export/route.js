import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { exportCreatorsCsv } from "@/app/api/utils/creatorsService";

// GET /api/creators/export
// 検索条件に一致する Creator 一覧を CSV としてエクスポート（Owner only）
// - クエリは /api/creators と同じ: search, platform, sort, archived=active|archived|all
// - include_archived=true は後方互換（archived=all 相当）
// - page/pageSize は無視し、内部で最大件数を制限（MAX_EXPORT_ROWS）
export async function GET(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const { searchParams } = new URL(request.url);

    const includeArchived = searchParams.get("include_archived") === "true";
    const archived = (searchParams.get("archived") || "").trim();

    const search = (searchParams.get("search") || "").trim();
    const platform = (searchParams.get("platform") || "").trim();
    const sort = (searchParams.get("sort") || "followers_desc").trim();

    // ✅ NEW: labels(list of strings in csv form) / listId (single)
    const labels = (searchParams.get("labels") || "").trim();
    const listId = (searchParams.get("listId") || "").trim();
    const runId = (searchParams.get("runId") || "").trim();

    const out = await exportCreatorsCsv({
      workspaceId,
      archived,
      includeArchived,
      search,
      platform,
      sort,
      labels,
      listId,
      runId,
    });

    const filename = out.filename;

    return new Response("\uFEFF" + out.csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Export-Limit": String(out.meta.limit),
        "X-Export-Returned": String(out.meta.returned),
        "X-Export-Truncated": String(out.meta.truncated),
      },
    });
  } catch (error) {
    console.error("GET /api/creators/export error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATORS_EXPORT_FAILED",
          message:
            error?.message || "クリエイターのCSVエクスポートに失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
