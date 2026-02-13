import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// GET /api/run-posts?page=1&pageSize=50&sort=date_desc&username=&caption=&dateFrom=&dateTo=&likesMin=&likesMax=&commentsMin=&commentsMax=&hashtags=&sponsored=all&runId=
export async function GET(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    // Ensure normalized table exists so this endpoint never 500s on fresh DBs
    await sql.transaction([
      sql`CREATE TABLE IF NOT EXISTS run_posts (
        id BIGSERIAL PRIMARY KEY,
        run_id BIGINT NOT NULL REFERENCES search_runs(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        post_id TEXT,
        owner_username TEXT,
        owner_full_name TEXT,
        post_caption TEXT,
        post_date TIMESTAMPTZ,
        likes_count BIGINT,
        comments_count BIGINT,
        play_count BIGINT,
        collect_count BIGINT,
        hashtags TEXT[],
        music_name TEXT,
        post_url TEXT,
        thumbnail_url TEXT,
        profile_image_url TEXT,
        is_sponsored BOOLEAN,
        location_name TEXT,
        created_at TIMESTAMPTZ DEFAULT now(),
        workspace_id BIGINT
      )`,
      sql`ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS workspace_id BIGINT`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_run_id ON run_posts(run_id)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_date ON run_posts(post_date DESC)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_likes ON run_posts(likes_count DESC)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_play ON run_posts(play_count DESC)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_owner ON run_posts(owner_username)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_hashtags ON run_posts USING GIN(hashtags)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_workspace_id ON run_posts(workspace_id)`,
    ]);

    const { searchParams } = new URL(request.url);
    const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
    const pageSize = Math.min(
      Math.max(parseInt(searchParams.get("pageSize") || "50", 10), 1),
      200,
    );
    const sort = (searchParams.get("sort") || "date_desc").toLowerCase();

    const username = (searchParams.get("username") || "").trim();
    const caption = (searchParams.get("caption") || "").trim();
    const dateFrom = (searchParams.get("dateFrom") || "").trim();
    const dateTo = (searchParams.get("dateTo") || "").trim();
    const likesMin = (searchParams.get("likesMin") || "").trim();
    const likesMax = (searchParams.get("likesMax") || "").trim();
    const commentsMin = (searchParams.get("commentsMin") || "").trim();
    const commentsMax = (searchParams.get("commentsMax") || "").trim();
    const hashtagsRaw = (searchParams.get("hashtags") || "").trim();
    const sponsored = (searchParams.get("sponsored") || "all").trim();
    const runIdRaw = (searchParams.get("runId") || "").trim();

    const where = ["workspace_id = $1"]; // ✅ workspace scope
    const values = [workspaceId];
    let p = 2;

    if (runIdRaw) {
      where.push(`run_id = $${p++}`);
      values.push(Number(runIdRaw));
    }

    if (username) {
      where.push(`LOWER(owner_username) LIKE LOWER($${p++})`);
      values.push(`%${username}%`);
    }
    if (caption) {
      where.push(`LOWER(post_caption) LIKE LOWER($${p++})`);
      values.push(`%${caption}%`);
    }
    if (dateFrom) {
      where.push(`post_date >= $${p++}`);
      values.push(new Date(dateFrom));
    }
    if (dateTo) {
      const dt = new Date(dateTo);
      if (!Number.isNaN(dt.getTime())) {
        dt.setHours(23, 59, 59, 999);
      }
      where.push(`post_date <= $${p++}`);
      values.push(dt);
    }
    if (likesMin !== "") {
      where.push(`likes_count >= $${p++}`);
      values.push(Number(likesMin) || 0);
    }
    if (likesMax !== "") {
      where.push(`likes_count <= $${p++}`);
      values.push(Number(likesMax) || 0);
    }
    if (commentsMin !== "") {
      where.push(`comments_count >= $${p++}`);
      values.push(Number(commentsMin) || 0);
    }
    if (commentsMax !== "") {
      where.push(`comments_count <= $${p++}`);
      values.push(Number(commentsMax) || 0);
    }
    if (hashtagsRaw) {
      const tags = hashtagsRaw
        .split(/[\,\s]+/)
        .map((t) => t.replace(/^#/, "").trim())
        .filter(Boolean);
      if (tags.length) {
        where.push(`hashtags && $${p++}`);
        values.push(tags);
      }
    }
    if (sponsored === "yes") {
      where.push(`is_sponsored = TRUE`);
    } else if (sponsored === "no") {
      where.push(`(is_sponsored = FALSE OR is_sponsored IS NULL)`);
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    let orderBy = "post_date DESC NULLS LAST";
    switch (sort) {
      case "date_asc":
        orderBy = "post_date ASC NULLS FIRST";
        break;
      case "likes_desc":
        orderBy = "likes_count DESC NULLS LAST";
        break;
      case "likes_asc":
        orderBy = "likes_count ASC NULLS LAST";
        break;
      case "comments_desc":
        orderBy = "comments_count DESC NULLS LAST";
        break;
      case "comments_asc":
        orderBy = "comments_count ASC NULLS LAST";
        break;
      case "play_desc":
        orderBy = "play_count DESC NULLS LAST";
        break;
      case "play_asc":
        orderBy = "play_count ASC NULLS LAST";
        break;
      default:
        orderBy = "post_date DESC NULLS LAST";
    }

    const offset = (page - 1) * pageSize;

    const countRows = await sql(
      `SELECT COUNT(*)::bigint AS total FROM run_posts ${whereSql}`,
      values,
    );
    const total = Number(countRows[0]?.total || 0);

    const items = await sql(
      `SELECT id, run_id, platform, post_id, owner_username, owner_full_name, post_caption, post_date,
              likes_count, comments_count, play_count, collect_count, hashtags, music_name,
              post_url, thumbnail_url, profile_image_url, is_sponsored, location_name
       FROM run_posts
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT $${p} OFFSET $${p + 1}`,
      [...values, pageSize, offset],
    );

    const mapped = items.map((r) => ({
      postId: r.post_id,
      postUrl: r.post_url,
      displayUrl: r.thumbnail_url,
      thumbnailUrl: r.thumbnail_url,
      postCaption: r.post_caption,
      postDate: r.post_date,
      hashtags: Array.isArray(r.hashtags) ? r.hashtags.join(", ") : "",
      hashtagsArray: r.hashtags || [],
      mentions: "",
      likesCount: Number(r.likes_count || 0),
      commentsCount: Number(r.comments_count || 0),
      postFormat: "video",
      isSponsored: !!r.is_sponsored,
      taggedAccounts: "",
      locationName: r.location_name || "",
      ownerFullName: r.owner_full_name || "",
      ownerUsername: r.owner_username || "",
      ownerId: "",
      profileImageUrl: r.profile_image_url || null,
      playCount: Number(r.play_count || 0),
      collectCount: Number(r.collect_count || 0),
      musicName: r.music_name || "",
    }));

    return Response.json({ items: mapped, total, page, pageSize });
  } catch (error) {
    console.error("Run posts list (all) error:", error);
    return Response.json(
      { error: error.message || "投稿の取得に失敗しました" },
      { status: 500 },
    );
  }
}
