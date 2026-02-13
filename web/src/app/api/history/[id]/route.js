import sql from "@/app/api/utils/sql";
import { upload } from "@/app/api/utils/upload";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import localizeErrorMessageJa from "@/app/api/utils/localizeErrorMessageJa";

function firstText(...values) {
  for (const value of values) {
    const s = String(value || "").trim();
    if (s) return s;
  }
  return "";
}

function firstNumber(...values) {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function toNumericCreatorId(...values) {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return Math.trunc(n);
  }
  return null;
}

function normalizeHandle(value) {
  return String(value || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
}

function pickCreatorUsername(creator) {
  return firstText(
    creator?.username,
    creator?.userName,
    creator?.ownerUsername,
    creator?.channelUsername,
    creator?.handle,
  );
}

function mapRunCreatorRowToCreator(row, defaultPlatform) {
  const profileImageUrl = firstText(row?.profile_image_url);
  return {
    creatorId: toNumericCreatorId(row?.creator_id),
    username: firstText(row?.username, row?.run_username),
    fullName: firstText(row?.full_name, row?.run_full_name),
    biography: firstText(row?.biography, row?.run_biography),
    followersCount: firstNumber(row?.followers_count, row?.run_followers_count),
    followsCount: firstNumber(row?.follows_count, row?.run_follows_count),
    postsCount: firstNumber(row?.posts_count, row?.run_posts_count),
    externalUrl: firstText(row?.external_url, row?.run_external_url),
    profileUrl: firstText(
      row?.profile_url,
      row?.external_url,
      row?.run_external_url,
    ),
    profile_image_url: profileImageUrl || null,
    profilePicUrl: profileImageUrl || null,
    profilePicUrlHD: profileImageUrl || null,
    iconUrl: profileImageUrl || null,
    platform: firstText(
      row?.platform,
      defaultPlatform,
      "instagram",
    ).toLowerCase(),
  };
}

function mergeCreatorWithRunCreatorRow(creator, row, defaultPlatform) {
  if (!row) {
    return creator;
  }

  const profileImageUrl = firstText(
    creator?.profile_image_url,
    creator?.profilePicUrlHD,
    creator?.profilePicUrl,
    creator?.iconUrl,
    row?.profile_image_url,
  );

  return {
    ...creator,
    creatorId: toNumericCreatorId(
      creator?.creatorId,
      creator?.creator_id,
      creator?.id,
      row?.creator_id,
    ),
    username: firstText(
      creator?.username,
      creator?.userName,
      creator?.ownerUsername,
      creator?.channelUsername,
      row?.username,
      row?.run_username,
    ),
    fullName: firstText(
      creator?.fullName,
      creator?.full_name,
      creator?.ownerFullName,
      creator?.channelName,
      creator?.nickName,
      row?.full_name,
      row?.run_full_name,
    ),
    biography: firstText(
      creator?.biography,
      creator?.bio,
      creator?.description,
      row?.biography,
      row?.run_biography,
    ),
    followersCount: firstNumber(
      creator?.followersCount,
      creator?.followers_count,
      row?.followers_count,
      row?.run_followers_count,
    ),
    followsCount: firstNumber(
      creator?.followsCount,
      creator?.follows_count,
      row?.follows_count,
      row?.run_follows_count,
    ),
    postsCount: firstNumber(
      creator?.postsCount,
      creator?.posts_count,
      row?.posts_count,
      row?.run_posts_count,
    ),
    externalUrl: firstText(
      creator?.externalUrl,
      creator?.external_url,
      row?.external_url,
      row?.run_external_url,
    ),
    profileUrl: firstText(
      creator?.profileUrl,
      creator?.profile_url,
      row?.profile_url,
      row?.external_url,
    ),
    profile_image_url: profileImageUrl || null,
    profilePicUrl: firstText(creator?.profilePicUrl, profileImageUrl) || null,
    profilePicUrlHD:
      firstText(
        creator?.profilePicUrlHD,
        creator?.profilePicUrl,
        profileImageUrl,
      ) || null,
    iconUrl: firstText(creator?.iconUrl, profileImageUrl) || null,
    platform: firstText(
      creator?.platform,
      row?.platform,
      defaultPlatform,
      "instagram",
    ).toLowerCase(),
  };
}

function mapCreatorMasterRowToRunCreatorLikeRow(row) {
  if (!row) return null;
  return {
    creator_id: row?.creator_id,
    username: row?.username,
    full_name: row?.full_name,
    biography: row?.biography,
    followers_count: row?.followers_count,
    follows_count: row?.follows_count,
    posts_count: row?.posts_count,
    profile_image_url: row?.profile_image_url,
    external_url: row?.external_url,
    profile_url: row?.profile_url,
    platform: row?.platform,
  };
}

export async function GET(request, { params: { id } }) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const rows = await sql(
      `SELECT sr.id, sr.search_type, sr.search_query, sr.created_at, sr.status, sr.error_message,
              sr.source_id,
              COALESCE(
                s.platform,
                NULLIF(LOWER(sr.job_payload->'manual'->>'platform'), ''),
                NULLIF(LOWER(sr.job_payload->>'platform'), '')
              ) AS platform,
              sr.job_started_at, sr.job_updated_at, sr.job_completed_at,
              sr.apify_run_id,
              sr.results, sr.creators
       FROM search_runs sr
       LEFT JOIN sources s ON s.id = sr.source_id AND s.workspace_id = sr.workspace_id
       WHERE sr.id = $1 
         AND sr.workspace_id = $2`,
      [id, workspaceId],
    );
    if (rows.length === 0) {
      return Response.json({ error: "履歴が見つかりません" }, { status: 404 });
    }

    const run = rows[0];
    const isManual = String(run?.search_type || "") === "manual_register";

    // manual_register は source 概念が基本不要なので、表示上は常に Source:—
    if (isManual) {
      run.source_id = null;
    }

    // ✅ manual_register: if creators JSON is empty, derive creators from run_creators JOIN creators
    const creatorsFromRun = Array.isArray(run?.creators) ? run.creators : null;
    const needsManualCreatorsFill =
      String(run?.search_type || "") === "manual_register" &&
      (!Array.isArray(creatorsFromRun) || creatorsFromRun.length === 0);

    if (needsManualCreatorsFill) {
      try {
        const creatorRows = await sql(
          `SELECT
             rc.id AS run_creator_id,
             rc.creator_id,
             COALESCE(c.username, rc.username) AS username,
             c.full_name,
             c.bio,
             c.profile_image_url,
             c.followers_count,
             c.follows_count,
             c.posts_count,
             c.external_url,
             c.profile_url,
             c.platform
           FROM run_creators rc
           LEFT JOIN creators c
             ON c.workspace_id = rc.workspace_id
            AND c.id = rc.creator_id
           WHERE rc.run_id = $1
             AND rc.workspace_id = $2
           ORDER BY rc.id DESC
           LIMIT 500`,
          [Number(run.id), workspaceId],
        );

        const baseCreators = (creatorRows || [])
          .filter((r) => r && r.username)
          .map((r) => {
            const profileImageUrl = r.profile_image_url || null;
            return {
              creatorId: r?.creator_id != null ? Number(r.creator_id) : null,
              username: String(r.username || ""),
              fullName: String(r.full_name || ""),
              biography: String(r.bio || ""),
              followersCount:
                r.followers_count != null ? Number(r.followers_count) : 0,
              followsCount:
                r.follows_count != null ? Number(r.follows_count) : 0,
              postsCount: r.posts_count != null ? Number(r.posts_count) : 0,
              externalUrl: String(r.external_url || ""),
              profileUrl: String(r.profile_url || ""),
              // fields used by useCreatorsData icon logic
              profile_image_url: profileImageUrl,
              profilePicUrl: profileImageUrl,
              profilePicUrlHD: profileImageUrl,
              iconUrl: profileImageUrl,
              latestPosts: [],
              platform: String(r.platform || run.platform || "instagram"),
            };
          });

        // ✅ Fill latestPosts from latest12_posts (max 12 per creator) so UI computes averages from 12 posts.
        // Must avoid N+1: fetch for all creatorIds in one query.
        const creatorIds = Array.from(
          new Set(
            baseCreators
              .map((c) => c?.creatorId)
              .filter((cid) => Number.isFinite(cid) && cid > 0),
          ),
        );

        let latestByCreatorId = new Map();
        if (creatorIds.length > 0) {
          const postRows = await sql(
            `WITH ranked AS (
              SELECT
                lp.creator_id,
                lp.thumbnail_url,
                lp.likes_count,
                lp.comments_count,
                lp.post_date,
                lp.id,
                ROW_NUMBER() OVER (
                  PARTITION BY lp.creator_id
                  ORDER BY lp.post_date DESC NULLS LAST, lp.id DESC
                ) AS rn
              FROM latest12_posts lp
              WHERE lp.workspace_id = $1
                AND lp.creator_id = ANY($2)
            )
            SELECT
              creator_id,
              thumbnail_url,
              likes_count,
              comments_count,
              post_date
            FROM ranked
            WHERE rn <= 12
            ORDER BY creator_id, rn`,
            [workspaceId, creatorIds],
          );

          latestByCreatorId = new Map();
          for (const p of postRows || []) {
            const cid = p?.creator_id != null ? Number(p.creator_id) : null;
            if (!cid) continue;
            if (!latestByCreatorId.has(cid)) latestByCreatorId.set(cid, []);

            const thumb = p?.thumbnail_url ? String(p.thumbnail_url) : null;
            latestByCreatorId.get(cid).push({
              // UI expects these keys for thumbnails + averages
              display_hosted_url: thumb,
              displayUrl: thumb,
              likesCount: p?.likes_count != null ? Number(p.likes_count) : 0,
              commentsCount:
                p?.comments_count != null ? Number(p.comments_count) : 0,
              timestamp: p?.post_date || null,
            });
          }
        }

        run.creators = baseCreators.map((c) => {
          const cid = c?.creatorId != null ? Number(c.creatorId) : null;
          const latest = cid ? latestByCreatorId.get(cid) || [] : [];
          return { ...c, latestPosts: latest };
        });
      } catch (e) {
        console.error(
          "History get: failed to derive manual_register creators",
          e,
        );
        // best-effort: keep run.creators as-is
      }
    }

    // run.creators の各要素に creatorId / 補完フィールドを付与し、
    // クリエイターページと同じ統計ソース（creator_id 基準）を引ける状態にする。
    try {
      const runCreatorRows = await sql(
        `SELECT
           rc.creator_id,
           rc.username AS run_username,
           rc.full_name AS run_full_name,
           rc.biography AS run_biography,
           rc.followers_count AS run_followers_count,
           rc.follows_count AS run_follows_count,
           rc.posts_count AS run_posts_count,
           rc.profile_image_url AS run_profile_image_url,
           rc.external_url AS run_external_url,
           COALESCE(c.username, rc.username) AS username,
           COALESCE(c.full_name, rc.full_name) AS full_name,
           COALESCE(c.bio, rc.biography) AS biography,
           COALESCE(c.followers_count, rc.followers_count) AS followers_count,
           COALESCE(c.follows_count, rc.follows_count) AS follows_count,
           COALESCE(c.posts_count, rc.posts_count) AS posts_count,
           COALESCE(c.profile_image_url, rc.profile_image_url) AS profile_image_url,
           COALESCE(c.external_url, rc.external_url) AS external_url,
           c.profile_url AS profile_url,
           COALESCE(c.platform, rc.platform) AS platform
         FROM run_creators rc
         LEFT JOIN creators c
           ON c.workspace_id = rc.workspace_id
          AND c.id = rc.creator_id
         WHERE rc.run_id = $1
           AND rc.workspace_id = $2
         ORDER BY rc.id DESC
         LIMIT 2000`,
        [Number(run.id), workspaceId],
      );

      const rowByUsername = new Map();
      for (const row of runCreatorRows || []) {
        const key = normalizeHandle(
          firstText(row?.username, row?.run_username),
        );
        if (!key) continue;
        if (!rowByUsername.has(key)) {
          rowByUsername.set(key, row);
        }
      }

      const currentCreators = Array.isArray(run?.creators) ? run.creators : [];
      if (currentCreators.length > 0) {
        const unresolvedUsernames = Array.from(
          new Set(
            currentCreators
              .filter((creator) => {
                const creatorId = toNumericCreatorId(
                  creator?.creatorId,
                  creator?.creator_id,
                  creator?.id,
                );
                return !creatorId;
              })
              .map((creator) => normalizeHandle(pickCreatorUsername(creator)))
              .filter(Boolean),
          ),
        );

        let masterRowByUsername = new Map();
        if (unresolvedUsernames.length > 0) {
          const normalizedPlatform = firstText(run?.platform).toLowerCase();
          const creatorMasterRows = await sql(
            `SELECT
               c.id AS creator_id,
               c.username,
               c.full_name,
               c.bio AS biography,
               c.followers_count,
               c.follows_count,
               c.posts_count,
               c.profile_image_url,
               c.external_url,
               c.profile_url,
               c.platform
             FROM creators c
             WHERE c.workspace_id = $1
               AND c.username IS NOT NULL
               AND LOWER(TRIM(LEADING '@' FROM c.username)) = ANY($2::text[])
               AND ($3::text = '' OR LOWER(COALESCE(c.platform, '')) = $3::text)
             ORDER BY c.id DESC`,
            [workspaceId, unresolvedUsernames, normalizedPlatform],
          );

          masterRowByUsername = new Map();
          for (const row of creatorMasterRows || []) {
            const key = normalizeHandle(row?.username);
            if (!key || masterRowByUsername.has(key)) continue;
            masterRowByUsername.set(key, row);
          }
        }

        run.creators = currentCreators.map((creator) => {
          const key = normalizeHandle(pickCreatorUsername(creator));
          const runCreatorHit = key ? rowByUsername.get(key) : null;
          if (runCreatorHit) {
            return mergeCreatorWithRunCreatorRow(
              creator,
              runCreatorHit,
              run.platform,
            );
          }

          const creatorMasterHit = key ? masterRowByUsername.get(key) : null;
          return mergeCreatorWithRunCreatorRow(
            creator,
            mapCreatorMasterRowToRunCreatorLikeRow(creatorMasterHit),
            run.platform,
          );
        });
      } else if (runCreatorRows.length > 0) {
        run.creators = runCreatorRows.map((row) =>
          mapRunCreatorRowToCreator(row, run.platform),
        );
      }
    } catch (e) {
      console.error("History get: failed to enrich creators with creatorId", e);
    }

    return Response.json({
      run: {
        ...run,
        error_message:
          localizeErrorMessageJa(run?.error_message, { fallbackGeneric: true }) ||
          null,
        // ✅ manual_register は Source を表示しない
        sourceId: isManual ? null : (run?.source_id ?? null),
      },
    });
  } catch (error) {
    console.error("History get error:", error);
    const message =
      localizeErrorMessageJa(error?.message, { fallbackGeneric: true }) ||
      "履歴の取得に失敗しました";
    return Response.json(
      { error: message },
      { status: 500 },
    );
  }
}

// creators を後追いで保存・更新するためのPATCH
export async function PATCH(request, { params: { id } }) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const body = await request.json().catch(() => ({}));
    const { creators } = body || {};

    if (!Array.isArray(creators)) {
      return Response.json(
        { error: "creators は配列である必要があります" },
        { status: 400 },
      );
    }

    // 画像ホスティング: creators配列のプロフィールと最新投稿画像
    const unique = new Set();
    const collect = (u) => {
      if (u && typeof u === "string" && u.startsWith("http")) unique.add(u);
    };

    const enriched = (creators || []).map((c) => {
      const copy = { ...c };
      const icon = c?.profilePicUrlHD || c?.profilePicUrl || null;
      collect(icon);
      copy.profile_image_original_url = icon || null;
      const lp = Array.isArray(c?.latestPosts) ? c.latestPosts : [];
      copy.latestPosts = lp.map((p) => {
        const d = p?.displayUrl || null;
        collect(d);
        return { ...p, display_original_url: d || null };
      });
      return copy;
    });

    const all = Array.from(unique);
    const map = new Map();
    const BATCH = 30;
    for (let i = 0; i < all.length; i += BATCH) {
      const part = all.slice(i, i + BATCH);
      const settled = await Promise.allSettled(
        part.map(async (u) => {
          const { url } = await upload({ url: u });
          return { u, url: url || null };
        }),
      );
      for (const s of settled)
        if (s.status === "fulfilled") map.set(s.value.u, s.value.url);
    }

    for (const c of enriched) {
      const ih = c.profile_image_original_url || null;
      c.profile_image_hosted_url = ih ? map.get(ih) || null : null;
      if (c.profile_image_hosted_url) {
        if (c.profilePicUrlHD) c.profilePicUrlHD = c.profile_image_hosted_url;
        if (c.profilePicUrl && !c.profilePicUrlHD)
          c.profilePicUrl = c.profile_image_hosted_url;
      }
      if (Array.isArray(c.latestPosts)) {
        c.latestPosts = c.latestPosts.map((p) => {
          const d = p.display_original_url || p.displayUrl || null;
          const hosted = d ? map.get(d) || null : null;
          return {
            ...p,
            display_hosted_url: hosted,
            displayUrl: hosted || p.displayUrl || null,
          };
        });
      }
    }

    const rows = await sql(
      `UPDATE search_runs
       SET creators = $2
       WHERE id = $1 AND workspace_id = $3
       RETURNING id`,
      [id, JSON.stringify(enriched), workspaceId],
    );

    if (rows.length === 0) {
      return Response.json(
        { error: "対象の履歴がありません" },
        { status: 404 },
      );
    }

    return Response.json({ ok: true, id: rows[0].id });
  } catch (error) {
    console.error("History patch error:", error);
    const message =
      localizeErrorMessageJa(error?.message, { fallbackGeneric: true }) ||
      "履歴の更新に失敗しました";
    return Response.json(
      { error: message },
      { status: 500 },
    );
  }
}
