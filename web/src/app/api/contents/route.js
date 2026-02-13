import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// GET /api/contents?page=1&pageSize=50&sort=date_desc&username=&caption=&dateFrom=&dateTo=&likesMin=&likesMax=&commentsMin=&commentsMax=&hashtags=&sponsored=all&runId=
// NOTE: v1.1 仕様に合わせて deleted_at IS NULL のみ返す（削除済みは含めない）。
export async function GET(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const { searchParams } = new URL(request.url);
    const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
    const pageSize = Math.min(
      Math.max(parseInt(searchParams.get("pageSize") || "50", 10), 1),
      200,
    );
    const sort = (searchParams.get("sort") || "date_desc").toLowerCase();

    // ✅ normalize platform early (trim + toLowerCase) so it's stable even if callers send mixed case
    const platformRaw = (searchParams.get("platform") || "")
      .trim()
      .toLowerCase();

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

    const where = ["deleted_at IS NULL", "workspace_id = $1"]; // 墓石はデフォルト非表示 + workspace scope
    const values = [workspaceId];
    let p = 2;

    // IMPORTANT:
    // run_id で直接絞ると、同じ post_id が別 run で再登場した時に
    // ON CONFLICT UPDATE で run_id が更新されず「新しい run の items が0」になり得る。
    // そのため runId 指定時は content_sources 経由で絞り込む。
    if (runIdRaw) {
      where.push(
        `id IN (SELECT content_id FROM content_sources WHERE source_id = $${p++} AND workspace_id = $1)`,
      );
      values.push(Number(runIdRaw));
    }

    // ✅ platform filter (only when platform is provided and not "all")
    // NOTE: store the value in lowercase; compare using LOWER() to be resilient.
    if (platformRaw && platformRaw !== "all") {
      where.push(`LOWER(platform) = $${p++}`);
      values.push(platformRaw);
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
              post_url, thumbnail_url, profile_image_url, is_sponsored, location_name,
              deleted_at, media_status, media_deleted_at, engagement_count, engagement_rate
       FROM run_posts
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT $${p} OFFSET $${p + 1}`,
      [...values, pageSize, offset],
    );

    const mapped = items.map((r) => ({
      id: r.id,
      runId: r.run_id,
      platform: r.platform,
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
      viewsCount: Number(r.play_count || 0),
      sharesCount: null,
      savesCount: Number(r.collect_count || 0),
      engagementCount: r.engagement_count ? Number(r.engagement_count) : null,
      engagementRate: r.engagement_rate,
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
      deletedAt: r.deleted_at,
      mediaStatus: r.media_status || "kept",
      mediaDeletedAt: r.media_deleted_at,
    }));

    return Response.json({
      success: true,
      data: {
        items: mapped,
        total,
        page,
        pageSize,
      },
    });
  } catch (error) {
    console.error("Contents list error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CONTENTS_LIST_FAILED",
          message:
            error?.message ||
            "コンテンツの取得に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
