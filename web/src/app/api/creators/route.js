import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { listCreators } from "@/app/api/utils/creatorsService";

const NUMERIC_RANGE_KEYS = [
  "followersCountMin",
  "followersCountMax",
  "followsCountMin",
  "followsCountMax",
  "ffRatioMin",
  "ffRatioMax",
  "recentPostCountMin",
  "recentPostCountMax",
  "avgLikesRecentMin",
  "avgLikesRecentMax",
  "avgCommentsRecentMin",
  "avgCommentsRecentMax",
  "avgEngRecentMin",
  "avgEngRecentMax",
  "engRateRecentMin",
  "engRateRecentMax",
  "avgViewsRecentMin",
  "avgViewsRecentMax",
  "relatedPostCountMin",
  "relatedPostCountMax",
  "avgLikesRelatedMin",
  "avgLikesRelatedMax",
  "avgCommentsRelatedMin",
  "avgCommentsRelatedMax",
  "avgEngRelatedMin",
  "avgEngRelatedMax",
  "engRateRelatedMin",
  "engRateRelatedMax",
  "avgViewsRelatedMin",
  "avgViewsRelatedMax",
];

export async function GET(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const { searchParams } = new URL(request.url);

    const includeArchived = searchParams.get("include_archived") === "true";
    const archived = (searchParams.get("archived") || "").trim();

    const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
    const pageSize = Math.min(
      Math.max(parseInt(searchParams.get("pageSize") || "50", 10), 1),
      200,
    );

    const search = (searchParams.get("search") || "").trim();
    const platform = (searchParams.get("platform") || "").trim();
    const sort = (searchParams.get("sort") || "followers_desc").trim();

    // ✅ NEW: labels(list of strings in csv form) / listId (single)
    const labels = (searchParams.get("labels") || "").trim();
    const listId = (searchParams.get("listId") || "").trim();

    // ✅ NEW: excludeListId (single) - exclude creators already in the list (DB-level)
    const excludeListId = (searchParams.get("excludeListId") || "").trim();
    const runId = (searchParams.get("runId") || "").trim();
    const numericRangeFilters = {};
    NUMERIC_RANGE_KEYS.forEach((key) => {
      const value = (searchParams.get(key) || "").trim();
      if (!value) return;
      numericRangeFilters[key] = value;
    });

    const data = await listCreators({
      workspaceId,
      archived,
      includeArchived,
      page,
      pageSize,
      search,
      platform,
      sort,
      labels,
      listId,
      excludeListId,
      runId,
      numericRangeFilters,
    });

    return Response.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("GET /api/creators error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATORS_LIST_FAILED",
          message: error?.message || "クリエイター一覧の取得に失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
