import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { requireActiveSubscription } from "@/app/api/utils/subscriptionGuard";
import { validateApifyToken } from "@/app/api/search-influencers/validation";
import { fetchInstagramProfiles } from "@/app/api/search-influencers/platforms/instagram";
import { normalizeProfiles } from "@/app/api/search-influencers/processors/normalizeProfiles";
import { hostImages } from "@/app/api/history/imageHosting";

function optNumber(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// POST /api/creators/:id/fetch-profile
// 指定 Creator の Instagram プロフィール + Latest12 投稿を取得し、latest12_posts / creators を更新する
export async function POST(request, { params }) {
  const rawId = params?.id;
  const creatorId = Number(rawId);

  if (!rawId || Number.isNaN(creatorId) || creatorId <= 0) {
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_CREATOR_ID",
          message: "有効なクリエイターIDではありません。",
        },
      },
      { status: 400 },
    );
  }

  // ✅ Phase2: ownerAllowlist + membership検証で workspace を確定
  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;
  const workspaceId = ctx.workspaceId;

  // ✅ Day4: paid workspace only
  const sub = await requireActiveSubscription(workspaceId);
  if (!sub.ok) return sub.response;

  let runId = null;
  let currentPhase = "create_run";

  try {
    // Creator 情報取得（workspaceスコープ）
    const creators = await sql(
      `SELECT id, platform, username, followers_count
       FROM creators
       WHERE id = $1 AND workspace_id = $2`,
      [creatorId, workspaceId],
    );

    if (!creators.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "CREATOR_NOT_FOUND",
            message: "指定されたクリエイターが見つかりません。",
          },
        },
        { status: 404 },
      );
    }

    const creator = creators[0];
    const platform = String(creator.platform || "").toLowerCase();

    if (platform !== "instagram") {
      return Response.json(
        {
          success: false,
          error: {
            code: "PLATFORM_NOT_SUPPORTED",
            message: "プロフィール取得は現在 Instagram のみ対応しています。",
          },
        },
        { status: 400 },
      );
    }

    const usernameRaw = (creator.username || "").trim();
    if (!usernameRaw) {
      return Response.json(
        {
          success: false,
          error: {
            code: "USERNAME_NOT_FOUND",
            message: "クリエイターのユーザー名が登録されていません。",
          },
        },
        { status: 400 },
      );
    }

    const username = usernameRaw.replace(/^@/, "");
    const searchQuery = `${platform}:${username}`;

    // Apify トークン確認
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

    // 二重実行ガード: DB の一意制約で制御（search_type='profile_latest12' ＋ search_query ＋ status='running'）
    // → ここでは事前SELECTせず、INSERT時の一意制約違反を 409 にマップする

    // search_runs に running で記録（workspace_id を保存）
    currentPhase = "create_run";
    let runCreatedAt = null;
    try {
      const runRows = await sql(
        `INSERT INTO search_runs (workspace_id, search_type, search_query, results, creators, created_at, status, error_message)
         VALUES ($1, 'profile_latest12', $2, '[]'::jsonb, '[]'::jsonb, now(), 'running', NULL)
         RETURNING id, created_at`,
        [workspaceId, searchQuery],
      );
      runId = runRows[0].id;
      runCreatedAt = runRows[0].created_at;
    } catch (e) {
      // 一意制約違反（すでに同一 search_query で running の行が存在）→ 409 を返す
      if (e && (e.code === "23505" || e.code === "unique_violation")) {
        return Response.json(
          {
            success: false,
            error: {
              code: "PROFILE_FETCH_RUNNING",
              message:
                "このクリエイターのプロフィール取得は既に実行中です。しばらく待ってから再度お試しください。",
            },
          },
          { status: 409 },
        );
      }
      throw e;
    }

    // プロフィール + Latest12 取得
    currentPhase = "fetch_profile";
    const items = await fetchInstagramProfiles([username], APIFY_API_TOKEN);
    const normalized = normalizeProfiles(items, [username], platform) || [];
    const rawProfile = normalized[0];

    if (!rawProfile) {
      throw new Error("プロフィール情報を取得できませんでした。");
    }

    // Host images via Uploadcare (Anything upload) so the browser can display them.
    const profile = await hostAndSanitizeInstagramProfile(rawProfile);
    if (!profile) {
      throw new Error("プロフィール画像のホスティングに失敗しました。");
    }

    // --- NEW: store relatedProfiles + platformUserId (if available)
    const platformUserIdFromProfile =
      profile?.platformUserId ||
      profile?.userId ||
      profile?.id ||
      profile?.pk ||
      profile?.pkId ||
      null;
    const relatedProfiles = Array.isArray(profile.relatedProfiles)
      ? profile.relatedProfiles
      : [];

    const latestPosts = Array.isArray(profile.latestPosts)
      ? profile.latestPosts.slice(0, 12)
      : [];

    if (!latestPosts.length) {
      throw new Error("Latest12投稿が取得できませんでした。");
    }

    // search_runs に結果を書き戻し（results / creators を更新）
    const resultsForRun = latestPosts.map((p) => ({
      postId: p.postId || null,
      postUrl: p.postUrl || null,
      shortcode: p.shortcode || null,
      displayUrl: p.displayUrl || null,
      postCaption: p.postCaption || "",
      ownerUsername: p.ownerUsername || username || "",
      likesCount: Number(p.likesCount || 0) || 0,
      commentsCount: Number(p.commentsCount || 0) || 0,
      timestamp: p.timestamp || null,
    }));

    const creatorsForRun = [
      {
        username: profile.username || username,
        fullName: profile.fullName || "",
        biography: profile.biography || "",
        externalUrl: profile.externalUrl || "",
        followersCount: optNumber(profile.followersCount),
        followsCount: optNumber(profile.followsCount),
        postsCount: optNumber(profile.postsCount),
        profilePicUrlHD: profile.profilePicUrlHD || null,
        profilePicUrl: profile.profilePicUrl || null,
      },
    ];

    await sql(
      `UPDATE search_runs
       SET results = $1::jsonb,
           creators = $2::jsonb
       WHERE id = $3 AND workspace_id = $4`,
      [
        JSON.stringify(resultsForRun),
        JSON.stringify(creatorsForRun),
        runId,
        workspaceId,
      ],
    );

    // latest12_posts / creators を更新
    currentPhase = "update_latest12";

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
        const thumbnail =
          lp.displayUrl ||
          lp.thumbnailUrl ||
          (Array.isArray(lp.imageUrls) && lp.imageUrls[0]) ||
          null;
        const postUrl =
          lp.postUrl ||
          lp.url ||
          (shortcode ? `https://www.instagram.com/p/${shortcode}/` : null);

        return {
          creatorId,
          platformPostId,
          ownerUsername: lp.ownerUsername || profile.username || username,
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

    if (!latestRows.length) {
      throw new Error("Latest12投稿のIDが取得できませんでした。");
    }

    const values = [];
    const paramsArr = [];
    let p2 = 1;
    for (const row of latestRows) {
      values.push(
        `($${p2++}, $${p2++}, $${p2++}, $${p2++}, $${p2++}, $${p2++}, $${p2++}, $${p2++}, $${p2++}, $${p2++}, $${p2++}, $${p2++}, $${p2++})`,
      );
      paramsArr.push(
        workspaceId,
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
         post_date = EXCLUDED.post_date,
         owner_username = EXCLUDED.owner_username,
         post_caption = EXCLUDED.post_caption,
         likes_count = EXCLUDED.likes_count,
         comments_count = EXCLUDED.comments_count,
         play_count = EXCLUDED.play_count,
         collect_count = EXCLUDED.collect_count,
         thumbnail_url = EXCLUDED.thumbnail_url,
         post_url = EXCLUDED.post_url`;

    // --- プロフィール項目は最新で上書き（workspaceスコープ）
    // Neonの sql.transaction は「クエリ配列」形式で使う（callbackで逐次awaitしない）
    const followers = optNumber(profile.followersCount);
    const follows = optNumber(profile.followsCount);
    const postsCount = optNumber(profile.postsCount);
    const ffRatio =
      followers !== null && follows !== null && followers > 0
        ? (follows / followers) * 100
        : null;

    await sql.transaction([
      sql`DELETE FROM latest12_posts WHERE creator_id = ${creatorId} AND workspace_id = ${workspaceId}`,
      sql(insertSql, paramsArr),
      sql(
        `UPDATE creators
         SET platform_user_id = COALESCE($2, creators.platform_user_id),
             full_name = $3,
             profile_image_url = $4,
             bio = $5,
             external_url = $6,
             followers_count = $7,
             follows_count = $8,
             posts_count = $9,
             ff_ratio = $10,
             related_profiles = $11::jsonb,
             last_fetched_at = now(),
             updated_at = now()
         WHERE id = $1 AND workspace_id = $12`,
        [
          creatorId,
          platformUserIdFromProfile ? String(platformUserIdFromProfile) : null,
          profile.fullName || null,
          profile.profilePicUrlHD ||
            profile.profilePicUrl ||
            profile.profile_pic_url ||
            null,
          profile.biography || null,
          profile.externalUrl || null,
          followers,
          follows,
          postsCount,
          ffRatio,
          JSON.stringify(relatedProfiles),
          workspaceId,
        ],
      ),
      sql`UPDATE creators
          SET has_latest12 = true,
              latest12_fetched_at = now()
          WHERE id = ${creatorId} AND workspace_id = ${workspaceId}`,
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
               WHERE creator_id = $1 AND workspace_id = $2
               GROUP BY creator_id
             ) agg
             WHERE c.id = agg.creator_id AND c.workspace_id = $2`,
        [creatorId, workspaceId],
      ),
    ]);

    // 正常終了: search_runs を succeeded に
    currentPhase = "finalize";
    if (runId) {
      try {
        await sql(
          `UPDATE search_runs
           SET status = 'succeeded', error_message = NULL
           WHERE id = $1 AND workspace_id = $2`,
          [runId, workspaceId],
        );
      } catch (statusErr) {
        console.error(
          "Failed to mark profile_latest12 run as succeeded",
          statusErr,
        );
      }
    }

    return Response.json({
      success: true,
      data: {
        runId,
        creatorId,
        platform,
        username,
        latestCount: latestRows.length,
      },
    });
  } catch (error) {
    console.error("POST /api/creators/[id]/fetch-profile error:", error);

    if (runId) {
      const baseMessage =
        error && error.message ? String(error.message) : "Unknown error";
      const phaseTag = currentPhase ? `[phase=${currentPhase}] ` : "";
      const message = (phaseTag + baseMessage).slice(0, 500);
      try {
        await sql(
          `UPDATE search_runs
           SET status = 'failed', error_message = $1
           WHERE id = $2 AND workspace_id = $3`,
          [message, runId, workspaceId],
        );
      } catch (statusErr) {
        console.error(
          "Failed to mark profile_latest12 run as failed",
          statusErr,
        );
      }
    }

    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_FETCH_PROFILE_FAILED",
          message:
            error?.message ||
            "クリエイターのプロフィール取得（Latest12更新）に失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}

async function hostAndSanitizeInstagramProfile(profile) {
  const base = profile && typeof profile === "object" ? profile : null;
  if (!base) return null;

  const uniqueUrls = new Set();
  const collect = (u) => {
    if (u && typeof u === "string" && u.startsWith("http")) uniqueUrls.add(u);
  };

  collect(base.profilePicUrlHD);
  collect(base.profilePicUrl);
  // ✅ Some Apify payloads use snake_case for profile pic
  collect(base.profile_pic_url);

  const lp = Array.isArray(base.latestPosts) ? base.latestPosts : [];
  for (const p of lp) {
    collect(p?.displayUrl);
    collect(p?.thumbnailUrl);
    if (Array.isArray(p?.imageUrls) && p.imageUrls[0]) {
      collect(p.imageUrls[0]);
    }
  }

  // ✅ Host relatedProfiles icons too (never persist IG CDN raw URLs)
  const rp = Array.isArray(base.relatedProfiles) ? base.relatedProfiles : [];
  for (const related of rp) {
    collect(related?.profilePicUrlHD);
    collect(related?.profilePicUrl);
    collect(related?.profile_pic_url);
    collect(related?.profile_picture_url);
    collect(related?.profilePictureUrl);
    collect(related?.iconUrl);
    collect(related?.avatarUrl);
    collect(related?.imageUrl);
    collect(related?.pictureUrl);
    collect(related?.profile_image_url);
    collect(related?.profileImageUrl);
  }

  const urlList = Array.from(uniqueUrls);
  const hostedUrlMap = urlList.length ? await hostImages(urlList) : new Map();

  const hostedProfileImageUrl =
    (base.profilePicUrlHD ? hostedUrlMap.get(base.profilePicUrlHD) : null) ||
    (base.profilePicUrl ? hostedUrlMap.get(base.profilePicUrl) : null) ||
    (base.profile_pic_url ? hostedUrlMap.get(base.profile_pic_url) : null) ||
    null;

  const hostedLatestPosts = lp.map((p) => {
    const d = p?.displayUrl || null;
    const t = p?.thumbnailUrl || null;
    const i0 = Array.isArray(p?.imageUrls) ? p.imageUrls[0] : null;
    const hosted =
      (d ? hostedUrlMap.get(d) : null) ||
      (t ? hostedUrlMap.get(t) : null) ||
      (i0 ? hostedUrlMap.get(i0) : null) ||
      null;
    return {
      ...p,
      display_hosted_url: hosted,
      displayUrl: hosted,
      thumbnailUrl: hosted,
      imageUrls: hosted ? [hosted] : [],
    };
  });

  const hostedRelatedProfiles = rp.map((related) => {
    const cands = [
      related?.profilePicUrlHD,
      related?.profilePicUrl,
      related?.profile_pic_url,
      related?.profile_picture_url,
      related?.profilePictureUrl,
      related?.iconUrl,
      related?.avatarUrl,
      related?.imageUrl,
      related?.pictureUrl,
      related?.profile_image_url,
      related?.profileImageUrl,
    ].filter(Boolean);

    let hostedIcon = null;
    for (const cand of cands) {
      const maybe = hostedUrlMap.get(cand);
      if (maybe) {
        hostedIcon = maybe;
        break;
      }
    }

    return {
      ...related,
      profilePicUrlHD: hostedIcon,
      profilePicUrl: hostedIcon,
      profile_pic_url: hostedIcon,
      profile_picture_url: hostedIcon,
      profilePictureUrl: hostedIcon,
      iconUrl: hostedIcon,
      avatarUrl: hostedIcon,
      imageUrl: hostedIcon,
      pictureUrl: hostedIcon,
      profile_image_url: hostedIcon,
      profileImageUrl: hostedIcon,
    };
  });

  return {
    ...base,
    profilePicUrlHD: hostedProfileImageUrl,
    profilePicUrl: hostedProfileImageUrl,
    profile_pic_url: hostedProfileImageUrl,
    latestPosts: hostedLatestPosts,
    relatedProfiles: hostedRelatedProfiles,
  };
}
