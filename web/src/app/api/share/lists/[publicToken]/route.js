import sql from "@/app/api/utils/sql";
import { ensureListsSchema } from "../../../lists/route";

// GET /api/share/lists/:publicToken
// 認証不要で List 公開ビュー用のデータを返す
// query: page, pageSize, search, status, sort
export async function GET(request, { params }) {
  try {
    await ensureListsSchema();

    const token = (params?.publicToken || "").trim();
    if (!token) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_TOKEN",
            message: "公開トークンが不正です。",
          },
        },
        { status: 400 },
      );
    }

    const url = new URL(request.url);

    // ✅ Always paging (avoid large unauthenticated responses)
    const page = Math.max(1, Number(url.searchParams.get("page") || "1"));

    const pageSizeRaw = Number(url.searchParams.get("pageSize") || "50");
    const pageSize = Math.min(Math.max(1, pageSizeRaw || 50), 200);

    const status = (url.searchParams.get("status") || "all").trim();
    const search = (url.searchParams.get("search") || "").trim();
    const sort = (url.searchParams.get("sort") || "followers_desc").trim();

    const allowedStatuses = new Set(["all", "unreviewed", "ok", "ng", "hold"]);
    if (!allowedStatuses.has(status)) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_STATUS",
            message:
              "status は all / unreviewed / ok / ng / hold のいずれかを指定してください。",
          },
        },
        { status: 400 },
      );
    }

    const listRows = await sql(
      `SELECT id, workspace_id, name, description, created_at, updated_at
       FROM lists
       WHERE public_token = $1`,
      [token],
    );

    if (!listRows.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "LIST_NOT_FOUND",
            message: "この公開URLに対応するリストが見つかりません。",
          },
        },
        { status: 404 },
      );
    }

    const list = listRows[0];

    const workspaceIdRaw = list?.workspace_id;
    const workspaceIdNum = Number(workspaceIdRaw);
    const workspaceId =
      Number.isFinite(workspaceIdNum) && workspaceIdNum > 0
        ? workspaceIdNum
        : null;

    // Overall stats (not affected by filters)
    const statsRows = await sql(
      `SELECT
         COUNT(*)::bigint AS total,
         COUNT(*) FILTER (WHERE status = 'ok')::bigint AS ok_count,
         COUNT(*) FILTER (WHERE status = 'ng')::bigint AS ng_count,
         COUNT(*) FILTER (WHERE status = 'hold')::bigint AS hold_count,
         COUNT(*) FILTER (WHERE status = 'unreviewed')::bigint AS unreviewed_count
       FROM list_creators
       WHERE list_id = $1
         AND ($2::bigint IS NULL OR workspace_id = $2)`,
      [list.id, workspaceId],
    );

    const statsRow = statsRows[0] || {};

    let orderBy;
    switch (sort) {
      case "followers_asc":
        orderBy = "c.followers_count ASC NULLS LAST, c.id DESC";
        break;

      // ✅ following (follows_count)
      case "following_desc":
        orderBy = "c.follows_count DESC NULLS LAST, c.id DESC";
        break;
      case "following_asc":
        orderBy = "c.follows_count ASC NULLS LAST, c.id DESC";
        break;

      // ✅ unified "latest" sort (IG: latest12, others: recent)
      case "latest_avg_likes_desc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_likes_latest12 ELSE c.avg_likes_recent END) DESC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_likes_asc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_likes_latest12 ELSE c.avg_likes_recent END) ASC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_comments_desc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_comments_latest12 ELSE c.avg_comments_recent END) DESC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_comments_asc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_comments_latest12 ELSE c.avg_comments_recent END) ASC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_eng_desc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_eng_latest12 ELSE c.avg_eng_recent END) DESC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_eng_asc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_eng_latest12 ELSE c.avg_eng_recent END) ASC NULLS LAST, c.id DESC";
        break;
      case "latest_eng_rate_desc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.eng_rate_latest12 ELSE c.eng_rate_recent END) DESC NULLS LAST, c.id DESC";
        break;
      case "latest_eng_rate_asc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.eng_rate_latest12 ELSE c.eng_rate_recent END) ASC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_views_desc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_views_latest12 ELSE c.avg_views_recent END) DESC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_views_asc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_views_latest12 ELSE c.avg_views_recent END) ASC NULLS LAST, c.id DESC";
        break;

      // ✅ related metrics
      case "related_post_count_desc":
        orderBy = "c.related_post_count DESC NULLS LAST, c.id DESC";
        break;
      case "related_post_count_asc":
        orderBy = "c.related_post_count ASC NULLS LAST, c.id DESC";
        break;
      case "related_avg_likes_desc":
        orderBy = "c.avg_likes_related DESC NULLS LAST, c.id DESC";
        break;
      case "related_avg_likes_asc":
        orderBy = "c.avg_likes_related ASC NULLS LAST, c.id DESC";
        break;
      case "related_avg_comments_desc":
        orderBy = "c.avg_comments_related DESC NULLS LAST, c.id DESC";
        break;
      case "related_avg_comments_asc":
        orderBy = "c.avg_comments_related ASC NULLS LAST, c.id DESC";
        break;
      case "related_avg_eng_desc":
        orderBy = "c.avg_eng_related DESC NULLS LAST, c.id DESC";
        break;
      case "related_avg_eng_asc":
        orderBy = "c.avg_eng_related ASC NULLS LAST, c.id DESC";
        break;
      case "related_eng_rate_desc":
        orderBy = "c.eng_rate_related DESC NULLS LAST, c.id DESC";
        break;
      case "related_eng_rate_asc":
        orderBy = "c.eng_rate_related ASC NULLS LAST, c.id DESC";
        break;
      case "related_avg_views_desc":
        orderBy = "c.avg_views_related DESC NULLS LAST, c.id DESC";
        break;
      case "related_avg_views_asc":
        orderBy = "c.avg_views_related ASC NULLS LAST, c.id DESC";
        break;

      // ✅ ff ratio
      case "ff_ratio_desc":
        orderBy = "c.ff_ratio DESC NULLS LAST, c.id DESC";
        break;
      case "ff_ratio_asc":
        orderBy = "c.ff_ratio ASC NULLS LAST, c.id DESC";
        break;

      // keep existing / fallback
      case "username_asc":
        orderBy = "LOWER(c.username) ASC, c.id DESC";
        break;
      case "username_desc":
        orderBy = "LOWER(c.username) DESC, c.id DESC";
        break;
      case "updated_desc":
        orderBy = "lc.updated_at DESC NULLS LAST, c.id DESC";
        break;

      case "followers_desc":
      default:
        orderBy = "c.followers_count DESC NULLS LAST, c.id DESC";
        break;
    }

    // Filters (applied to items + total)
    const whereClauses = [
      "lc.list_id = $1",
      "($2::bigint IS NULL OR lc.workspace_id = $2)",
      "($2::bigint IS NULL OR c.workspace_id = $2)",
    ];

    const values = [list.id, workspaceId];
    let p = 3;

    if (status !== "all") {
      whereClauses.push(`lc.status = $${p}`);
      values.push(status);
      p += 1;
    }

    if (search) {
      whereClauses.push(
        `(LOWER(c.username) LIKE LOWER($${p}) OR LOWER(c.full_name) LIKE LOWER($${p}) OR LOWER(c.bio) LIKE LOWER($${p}))`,
      );
      values.push(`%${search}%`);
      p += 1;
    }

    const whereSql = whereClauses.join(" AND ");

    const countRows = await sql(
      `SELECT COUNT(*)::bigint AS cnt
       FROM list_creators lc
       JOIN creators c ON c.id = lc.creator_id
       WHERE ${whereSql}`,
      values,
    );

    const total = Number(countRows?.[0]?.cnt || 0);
    const offset = (page - 1) * pageSize;

    const queryWithPagingValues = [...values, pageSize, offset];

    const rows = await sql(
      `WITH list_counts AS (
         SELECT creator_id, COUNT(*) AS list_count
         FROM list_creators
         WHERE ($2::bigint IS NULL OR workspace_id = $2)
         GROUP BY creator_id
       )
       SELECT
         c.id,
         c.platform,
         c.username,
         c.full_name,
         c.profile_image_url,
         c.bio,
         c.followers_count,
         c.follows_count,
         c.ff_ratio,
         c.has_latest12,
         c.latest12_fetched_at,
         lc.status,
         lc.note,
         lc.updated_at,
         COALESCE(lc_cnt.list_count, 0) AS list_count
       FROM list_creators lc
       JOIN creators c ON c.id = lc.creator_id
       LEFT JOIN list_counts lc_cnt ON lc_cnt.creator_id = c.id
       WHERE ${whereSql}
       ORDER BY ${orderBy}
       LIMIT $${p} OFFSET $${p + 1}`,
      queryWithPagingValues,
    );

    // Table-friendly shape (close to /api/lists/[id]/creators)
    const items = rows.map((r) => ({
      id: r.id,
      platform: r.platform,
      username: r.username,
      fullName: r.full_name,
      profileImageUrl: r.profile_image_url,
      bio: r.bio,
      followersCount: r.followers_count,
      followsCount: r.follows_count,
      ffRatio: r.ff_ratio,
      hasLatest12: Boolean(r.has_latest12),
      latest12FetchedAt: r.latest12_fetched_at,
      judgementStatus: r.status,
      judgementNote: r.note,
      status: r.status,
      note: r.note,
      membershipUpdatedAt: r.updated_at,
      listCount: Number(r.list_count || 0),
    }));

    // Backward-compatible alias (old share page uses `creators`)
    const creators = items.map((r) => ({
      id: r.id,
      platform: r.platform,
      username: r.username,
      fullName: r.fullName,
      profileImageUrl: r.profileImageUrl,
      followersCount: r.followersCount,
      ffRatio: r.ffRatio,
      status: r.status,
      note: r.note,
      membershipUpdatedAt: r.membershipUpdatedAt,
    }));

    return Response.json({
      success: true,
      data: {
        list: {
          id: list.id,
          name: list.name,
          description: list.description,
          createdAt: list.created_at,
          updatedAt: list.updated_at,
        },
        stats: {
          totalCreators: Number(statsRow.total || 0),
          okCount: Number(statsRow.ok_count || 0),
          ngCount: Number(statsRow.ng_count || 0),
          holdCount: Number(statsRow.hold_count || 0),
          unreviewedCount: Number(statsRow.unreviewed_count || 0),
        },
        // new interface (for CreatorsListTable)
        items,
        total,
        page,
        pageSize,
        // old interface (kept until share page is migrated)
        creators,
      },
    });
  } catch (error) {
    console.error("Public list share GET error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "PUBLIC_LIST_FETCH_FAILED",
          message:
            error?.message ||
            "リストの取得に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
