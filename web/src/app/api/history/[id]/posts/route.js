import sql from "@/app/api/utils/sql";
import { ensureNormalizedTables } from "@/app/api/history/schema";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// GET /api/history/[id]/posts?page=1&pageSize=50&sort=date_desc&username=&caption=&dateFrom=&dateTo=&likesMin=&likesMax=&commentsMin=&commentsMax=&hashtags=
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

    // ✅ 互換性: 追加カラム（YouTube/X）が無いDBでも落ちないように、先に最低限のスキーマを保証
    try {
      await ensureNormalizedTables();
    } catch (e) {
      console.error("Failed to ensure normalized tables in posts route", e);
    }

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

    // Build dynamic WHERE
    const where = ["run_id = $1", "workspace_id = $2"];
    const values = [Number(id), Number(workspaceId)];
    let p = 3;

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
      // include full day end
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
        .split(/[,\s]+/)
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

    // Sort mapping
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

    // Total count
    const countRows = await sql(
      `SELECT COUNT(*)::bigint AS total FROM run_posts ${whereSql}`,
      values,
    );
    const total = Number(countRows[0]?.total || 0);

    // --- NEW: run の検索クエリ（Xの input 欄で使う。X以外でも表示できてOK）
    let runQuery = "";
    try {
      const runRows = await sql(
        `SELECT search_query FROM search_runs WHERE id = $1 LIMIT 1`,
        [Number(id)],
      );
      runQuery = runRows?.[0]?.search_query
        ? String(runRows[0].search_query)
        : "";
    } catch (e) {
      console.error("Failed to load search_query for run", id, e);
      runQuery = "";
    }

    // Page items
    const items = await sql(
      `SELECT id, run_id, platform, post_id, owner_username, owner_full_name, post_caption, post_date,
              likes_count, comments_count, play_count, collect_count, retweet_count, quote_count, post_lang,
              hashtags, music_name,
              post_url, thumbnail_url, profile_image_url, is_sponsored, location_name,
              duration, post_text, channel_subscribers_count
       FROM run_posts
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT $${p} OFFSET $${p + 1}`,
      [...values, pageSize, offset],
    );

    // --- NEW: mention抽出（TikTok等でメンション一覧を安定表示するため）
    const extractMentionNames = (rawText) => {
      const text = String(rawText || "");
      if (!text) return [];

      // TikTok/Instagram/X などの一般的な @handle を抽出（英数/._ のみ）
      // NOTE: UI側でも fallback parsing はあるが、server mode でも同じ値を返すためにここで付与する
      const re = /@([A-Za-z0-9._]+)/g;
      const out = [];
      const seen = new Set();
      let m;
      while ((m = re.exec(text))) {
        const name = String(m[1] || "").trim();
        if (!name) continue;
        const k = name.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(name);
      }
      return out;
    };

    // Map to the same shape as existing UI expects
    const mapped = items.map((r) => {
      const rawText = r.post_text || r.post_caption || "";
      const mentionNames = extractMentionNames(rawText);

      return {
        postId: r.post_id,
        postUrl: r.post_url,
        displayUrl: r.thumbnail_url,
        thumbnailUrl: r.thumbnail_url,
        postCaption: r.post_caption,
        postDate: r.post_date,
        hashtags: Array.isArray(r.hashtags) ? r.hashtags.join(", ") : "",
        hashtagsArray: r.hashtags || [],
        // ✅ server mode でもメンション一覧が出るように付与
        mentionNames,
        mentions: mentionNames.length ? mentionNames.join(" ") : "",
        likesCount: Number(r.likes_count || 0),
        commentsCount: Number(r.comments_count || 0),
        postFormat: "video", // unknown here, not needed for filters
        isSponsored: !!r.is_sponsored,
        taggedAccounts: "",
        locationName: r.location_name || "",
        ownerFullName: r.owner_full_name || "",
        ownerUsername: r.owner_username || "",
        ownerId: "",
        profileImageUrl: r.profile_image_url || null,
        playCount: Number(r.play_count || 0),
        // X 用（XTable が参照する）
        retweetCount: Number(r.retweet_count || 0),
        quoteCount: Number(r.quote_count || 0),
        lang: r.post_lang || "",
        input: runQuery || "",

        // YouTube 用に UI が参照する追加フィールド（他platformは空でもOK）
        viewCount: Number(r.play_count || 0),
        duration: r.duration || "",
        text: r.post_text || "",
        numberOfSubscribers:
          r.channel_subscribers_count != null
            ? Number(r.channel_subscribers_count)
            : 0,
        collectCount: Number(r.collect_count || 0),
        musicName: r.music_name || "",
        sourcePlatform: String(r.platform || "").toLowerCase(),
      };
    });

    return Response.json({ items: mapped, total, page, pageSize });
  } catch (error) {
    console.error("Run posts list error:", error);
    return Response.json(
      { error: error.message || "投稿の取得に失敗しました" },
      { status: 500 },
    );
  }
}
