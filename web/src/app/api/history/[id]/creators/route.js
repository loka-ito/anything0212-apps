import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// GET /api/history/[id]/creators?page=1&pageSize=50&sort=followers_desc&username=&followersMin=&followersMax=
export async function GET(request, { params: { id } }) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const runRows = await sql(
      `SELECT workspace_id
       FROM search_runs
       WHERE id = $1
       LIMIT 1`,
      [Number(id)],
    );
    if (
      !runRows.length ||
      Number(runRows[0]?.workspace_id) !== Number(workspaceId)
    ) {
      return Response.json({ error: "履歴が見つかりません" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
    const pageSize = Math.min(
      Math.max(parseInt(searchParams.get("pageSize") || "50", 10), 1),
      200,
    );
    const sort = (searchParams.get("sort") || "followers_desc").toLowerCase();

    const username = (searchParams.get("username") || "").trim();
    const followersMin = (searchParams.get("followersMin") || "").trim();
    const followersMax = (searchParams.get("followersMax") || "").trim();

    const where = ["run_id = $1", "workspace_id = $2"];
    const values = [Number(id), Number(workspaceId)];
    let p = 3;

    if (username) {
      where.push(`LOWER(username) LIKE LOWER($${p++})`);
      values.push(`%${username}%`);
    }
    if (followersMin !== "") {
      where.push(`followers_count >= $${p++}`);
      values.push(Number(followersMin) || 0);
    }
    if (followersMax !== "") {
      where.push(`followers_count <= $${p++}`);
      values.push(Number(followersMax) || 0);
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    let orderBy = "followers_count DESC NULLS LAST";
    switch (sort) {
      case "followers_asc":
        orderBy = "followers_count ASC NULLS LAST";
        break;
      case "avg_likes_desc":
        orderBy = "avg_likes DESC NULLS LAST";
        break;
      case "avg_likes_asc":
        orderBy = "avg_likes ASC NULLS LAST";
        break;
      case "recent_desc":
        orderBy = "latest_post_date DESC NULLS LAST";
        break;
      case "recent_asc":
        orderBy = "latest_post_date ASC NULLS LAST";
        break;
      default:
        orderBy = "followers_count DESC NULLS LAST";
    }

    const offset = (page - 1) * pageSize;

    const countRows = await sql(
      `SELECT COUNT(*)::bigint AS total FROM run_creators ${whereSql}`,
      values,
    );
    const total = Number(countRows[0]?.total || 0);

    const items = await sql(
      `SELECT id, run_id, platform, username, full_name, biography, followers_count, follows_count, posts_count,
              profile_image_url, external_url, latest_post_date, latest_post_thumbnail_url, avg_likes, avg_comments,
              related_posts_count
       FROM run_creators
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT $${p} OFFSET $${p + 1}`,
      [...values, pageSize, offset],
    );

    const mapped = items.map((c) => ({
      username: c.username,
      fullName: c.full_name || "",
      biography: c.biography || "",
      followersCount: Number(c.followers_count || 0),
      followsCount: Number(c.follows_count || 0),
      postsCount: Number(c.posts_count || 0),
      profilePicUrlHD: c.profile_image_url || null,
      profilePicUrl: c.profile_image_url || null,
      externalUrl: c.external_url || "",
      latestPosts: c.latest_post_thumbnail_url
        ? [
            {
              displayUrl: c.latest_post_thumbnail_url,
              timestamp: c.latest_post_date,
              likesCount: c.avg_likes ? Number(c.avg_likes) : 0,
              commentsCount: c.avg_comments ? Number(c.avg_comments) : 0,
            },
          ]
        : [],
      _metrics: {
        avgLikes: c.avg_likes ? Number(c.avg_likes) : 0,
        avgComments: c.avg_comments ? Number(c.avg_comments) : 0,
        relatedPostsCount: Number(c.related_posts_count || 0),
        latestPostDate: c.latest_post_date,
      },
    }));

    return Response.json({ items: mapped, total, page, pageSize });
  } catch (error) {
    console.error("Run creators list error:", error);
    return Response.json(
      { error: error.message || "クリエイターの取得に失敗しました" },
      { status: 500 },
    );
  }
}
