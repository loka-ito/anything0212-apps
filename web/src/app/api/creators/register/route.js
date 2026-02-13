import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { requireActiveSubscription } from "@/app/api/utils/subscriptionGuard";
import { validateApifyToken } from "@/app/api/search-influencers/validation";
import { fetchInstagramProfiles } from "@/app/api/search-influencers/platforms/instagram";
import { normalizeProfiles } from "@/app/api/search-influencers/processors/normalizeProfiles";

function normStr(v) {
  return String(v || "").trim();
}

// DELETE requireOwner() + getToken/isOwnerUserId imports

// POST /api/creators/register
export async function POST(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    // ✅ Day4: paid workspace only
    const sub = await requireActiveSubscription(workspaceId);
    if (!sub.ok) return sub.response;

    const body = await request.json().catch(() => null);
    const platform = String(body?.platform || "").toLowerCase();
    const usernameRaw = normStr(body?.username || "");
    const username = usernameRaw.replace(/^@/, "");

    if (!platform || !username) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_INPUT",
            message: "platform と username が必要です。",
          },
        },
        { status: 400 },
      );
    }

    if (platform !== "instagram") {
      return Response.json(
        {
          success: false,
          error: {
            code: "PLATFORM_NOT_SUPPORTED",
            message: "現在は Instagram のみ対応しています。",
          },
        },
        { status: 400 },
      );
    }

    const tokenValidation = validateApifyToken();
    if (!tokenValidation.valid) {
      return Response.json(
        {
          success: false,
          error: {
            code: "APIFY_TOKEN_MISSING",
            message:
              tokenValidation.error ||
              "Apify APIトークンが設定されていません。",
          },
        },
        { status: tokenValidation.status || 400 },
      );
    }

    const { token: APIFY_API_TOKEN } = tokenValidation;

    const items = await fetchInstagramProfiles([username], APIFY_API_TOKEN);
    const normalized = normalizeProfiles(items, [username], platform) || [];
    const profile = normalized[0];

    if (!profile) {
      return Response.json(
        {
          success: false,
          error: {
            code: "PROFILE_NOT_FOUND",
            message: "プロフィール情報を取得できませんでした。",
          },
        },
        { status: 500 },
      );
    }

    const platformUserId = pickPlatformUserId(profile);

    // ✅ workspace scope
    const existing = await sql(
      `SELECT id
       FROM creators
       WHERE workspace_id = $1
         AND platform = $2
         AND lower(username) = lower($3)
       LIMIT 1`,
      [workspaceId, platform, username],
    );

    const followers =
      profile.followersCount != null ? Number(profile.followersCount) : null;
    const follows =
      profile.followsCount != null ? Number(profile.followsCount) : null;
    const ffRatio =
      followers != null && followers > 0 && follows != null
        ? (follows / followers) * 100
        : null;

    let creatorId = existing?.[0]?.id ? Number(existing[0].id) : null;

    if (!creatorId) {
      const rows = await sql(
        `INSERT INTO creators (
           workspace_id,
           platform,
           platform_user_id,
           username,
           full_name,
           profile_image_url,
           bio,
           external_url,
           followers_count,
           follows_count,
           posts_count,
           ff_ratio,
           related_profiles,
           last_fetched_at,
           created_at,
           updated_at
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,now(),now(),now())
         RETURNING id`,
        [
          workspaceId,
          platform,
          platformUserId,
          username,
          profile.fullName || null,
          profile.profilePicUrlHD || profile.profilePicUrl || null,
          profile.biography || null,
          profile.externalUrl || null,
          followers,
          follows,
          profile.postsCount != null ? Number(profile.postsCount) : null,
          ffRatio,
          JSON.stringify(profile.relatedProfiles || []),
        ],
      );
      creatorId = rows?.[0]?.id ? Number(rows[0].id) : null;
    } else {
      await sql(
        `UPDATE creators
         SET platform_user_id = COALESCE($3, creators.platform_user_id),
             full_name = $4,
             profile_image_url = $5,
             bio = $6,
             external_url = $7,
             followers_count = $8,
             follows_count = $9,
             posts_count = $10,
             ff_ratio = $11,
             related_profiles = $12::jsonb,
             last_fetched_at = now(),
             updated_at = now()
         WHERE id = $1 AND workspace_id = $2`,
        [
          creatorId,
          workspaceId,
          platformUserId,
          profile.fullName || null,
          profile.profilePicUrlHD || profile.profilePicUrl || null,
          profile.biography || null,
          profile.externalUrl || null,
          followers,
          follows,
          profile.postsCount != null ? Number(profile.postsCount) : null,
          ffRatio,
          JSON.stringify(profile.relatedProfiles || []),
        ],
      );
    }

    if (!creatorId) {
      throw new Error("creatorId を確定できませんでした");
    }

    // latest12
    const latestPosts = Array.isArray(profile.latestPosts)
      ? profile.latestPosts.slice(0, 12)
      : [];

    if (latestPosts.length > 0) {
      const latestRows = latestPosts
        .map((lp) => {
          const shortcode = lp.shortcode || lp.shortCode || null;
          const baseId = lp.postId || lp.id || shortcode || null;
          const platformPostId = baseId ? String(baseId) : null;

          const postDate = lp.timestamp ? new Date(lp.timestamp) : null;
          const likes = Number(lp.likesCount || 0) || 0;
          const comments = Number(lp.commentsCount || 0) || 0;
          const play = Number(lp.playCount || 0) || 0;
          const collect = Number(lp.collectCount || 0) || 0;
          const thumbnail = lp.displayUrl || lp.thumbnailUrl || null;
          const postUrl = lp.postUrl || lp.url || null;

          return {
            workspaceId,
            creatorId,
            platformPostId,
            ownerUsername: lp.ownerUsername || username,
            postCaption: lp.postCaption || "",
            postDate,
            likes,
            comments,
            play,
            collect,
            thumbnail,
            postUrl,
          };
        })
        .filter((row) => row.platformPostId);

      if (latestRows.length > 0) {
        const values = [];
        const params = [];
        let p = 1;
        for (const row of latestRows) {
          values.push(
            `($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++})`,
          );
          params.push(
            row.workspaceId,
            row.creatorId,
            platform,
            row.platformPostId,
            row.ownerUsername || null,
            row.postCaption || null,
            row.postDate,
            row.likes,
            row.comments,
            row.play,
            row.collect,
            row.thumbnail,
            row.postUrl,
          );
        }

        const insertSql = `INSERT INTO latest12_posts (
             workspace_id,
             creator_id,
             platform,
             platform_post_id,
             owner_username,
             post_caption,
             post_date,
             likes_count,
             comments_count,
             play_count,
             collect_count,
             thumbnail_url,
             post_url
           ) VALUES ${values.join(",")}
           ON CONFLICT (creator_id, platform_post_id) DO UPDATE SET
             workspace_id = EXCLUDED.workspace_id,
             post_date = EXCLUDED.post_date,
             owner_username = EXCLUDED.owner_username,
             post_caption = EXCLUDED.post_caption,
             likes_count = EXCLUDED.likes_count,
             comments_count = EXCLUDED.comments_count,
             play_count = EXCLUDED.play_count,
             collect_count = EXCLUDED.collect_count,
             thumbnail_url = EXCLUDED.thumbnail_url,
             post_url = EXCLUDED.post_url`;

        await sql.transaction([
          sql`DELETE FROM latest12_posts WHERE workspace_id = ${workspaceId} AND creator_id = ${creatorId}`,
          sql(insertSql, params),
          sql`UPDATE creators
              SET has_latest12 = true,
                  latest12_fetched_at = now()
              WHERE workspace_id = ${workspaceId} AND id = ${creatorId}`,
          sql(
            `UPDATE creators c
                 SET avg_likes_latest12 = agg.avg_likes,
                     avg_comments_latest12 = agg.avg_comments,
                     avg_eng_latest12 = agg.avg_eng,
                     eng_rate_latest12 = CASE
                       WHEN c.followers_count IS NOT NULL AND c.followers_count > 0
                       THEN agg.avg_eng / c.followers_count
                       ELSE NULL
                     END,
                     avg_views_latest12 = agg.avg_views
                 FROM (
                   SELECT
                     creator_id,
                     AVG(likes_count) AS avg_likes,
                     AVG(comments_count) AS avg_comments,
                     AVG(COALESCE(likes_count,0) + COALESCE(comments_count,0) + COALESCE(collect_count,0)) AS avg_eng,
                     AVG(play_count) AS avg_views
                   FROM latest12_posts
                   WHERE workspace_id = $1 AND creator_id = $2
                   GROUP BY creator_id
                 ) agg
                 WHERE c.workspace_id = $1 AND c.id = agg.creator_id`,
            [workspaceId, creatorId],
          ),
        ]);
      }
    }

    return Response.json({
      success: true,
      data: { creatorId, platform, username },
    });
  } catch (error) {
    console.error("POST /api/creators/register error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_REGISTER_FAILED",
          message: error?.message || "クリエイター登録に失敗しました",
        },
      },
      { status: 500 },
    );
  }
}

function pickPlatformUserId(profile) {
  const raw =
    profile?.platformUserId ||
    profile?.userId ||
    profile?.id ||
    profile?.pk ||
    profile?.pkId ||
    null;
  return raw != null ? String(raw) : null;
}
