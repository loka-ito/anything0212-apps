import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

function toNumberOrNull(v) {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// GET /api/run-creators?page=1&pageSize=50&sort=followers_desc&username=&followersMin=&followersMax=&runId=
export async function GET(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    // Ensure normalized table exists so this endpoint doesn't 500 on fresh DBs
    await sql.transaction([
      sql`CREATE TABLE IF NOT EXISTS run_creators (
        id BIGSERIAL PRIMARY KEY,
        run_id BIGINT NOT NULL REFERENCES search_runs(id) ON DELETE CASCADE,
        creator_id BIGINT,
        platform TEXT NOT NULL,
        username TEXT,
        full_name TEXT,
        biography TEXT,
        followers_count BIGINT,
        follows_count BIGINT,
        posts_count BIGINT,
        profile_image_url TEXT,
        external_url TEXT,
        latest_post_date TIMESTAMPTZ,
        latest_post_thumbnail_url TEXT,
        avg_likes NUMERIC(20,2),
        avg_comments NUMERIC(20,2),
        related_posts_count INTEGER,
        created_at TIMESTAMPTZ DEFAULT now(),
        workspace_id BIGINT
      )`,
      sql`ALTER TABLE run_creators ADD COLUMN IF NOT EXISTS workspace_id BIGINT`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_creators_run_id ON run_creators(run_id)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_creators_followers ON run_creators(followers_count DESC)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_creators_username ON run_creators(username)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_creators_creator_id ON run_creators(creator_id)`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_run_creators_run_creator_unique
           ON run_creators(run_id, creator_id)
           WHERE creator_id IS NOT NULL`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_creators_workspace_id ON run_creators(workspace_id)`,
    ]);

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
    const runIdRaw = (searchParams.get("runId") || "").trim();

    const where = ["workspace_id = $1"]; // ✅ workspace scope
    const values = [workspaceId];
    let p = 2;

    if (runIdRaw) {
      where.push(`run_id = $${p++}`);
      values.push(Number(runIdRaw));
    }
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
      `SELECT id, run_id, creator_id, platform, username, full_name, biography, followers_count, follows_count, posts_count,
              profile_image_url, external_url, latest_post_date, latest_post_thumbnail_url, avg_likes, avg_comments,
              related_posts_count
       FROM run_creators
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT $${p} OFFSET $${p + 1}`,
      [...values, pageSize, offset],
    );

    const mapped = items.map((c) => ({
      creatorId: c.creator_id ?? null,
      username: c.username,
      fullName: c.full_name || "",
      biography: c.biography || "",
      followersCount: toNumberOrNull(c.followers_count),
      followsCount: toNumberOrNull(c.follows_count),
      postsCount: toNumberOrNull(c.posts_count),
      profilePicUrlHD: c.profile_image_url || null,
      profilePicUrl: c.profile_image_url || null,
      externalUrl: c.external_url || "",
      latestPosts: c.latest_post_thumbnail_url
        ? [
            {
              displayUrl: c.latest_post_thumbnail_url,
              timestamp: c.latest_post_date,
              likesCount: c.avg_likes != null ? Number(c.avg_likes) : null,
              commentsCount:
                c.avg_comments != null ? Number(c.avg_comments) : null,
            },
          ]
        : [],
      _metrics: {
        avgLikes: c.avg_likes != null ? Number(c.avg_likes) : null,
        avgComments: c.avg_comments != null ? Number(c.avg_comments) : null,
        relatedPostsCount: toNumberOrNull(c.related_posts_count),
        latestPostDate: c.latest_post_date,
      },
    }));

    return Response.json({ items: mapped, total, page, pageSize });
  } catch (error) {
    console.error("Run creators list (all) error:", error);
    return Response.json(
      { error: error.message || "クリエイターの取得に失敗しました" },
      { status: 500 },
    );
  }
}
