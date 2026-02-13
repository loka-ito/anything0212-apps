import sql from "@/app/api/utils/sql";

// --- NEW: 観測性（書き込み系SQLで sqlPreview / paramsCount / sqlLabel を例外に付与）
function sqlPreview(text, maxLen = 360) {
  const s = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen) + "...";
}

async function sqlObserved(queryText, params, label = null) {
  try {
    return await sql(queryText, params);
  } catch (e) {
    const preview = sqlPreview(queryText, 380);
    const count = Array.isArray(params) ? params.length : 0;

    try {
      e.sqlPreview = preview;
      e.paramsCount = count;
      if (label) {
        e.sqlLabel = label;
      }
    } catch {
      // ignore
    }

    // message にも埋めておく（上位で拾えないケースの保険）
    const suffix = ` | sqlPreview="${preview}" | paramsCount=${count}`;
    try {
      const base = e?.message ? String(e.message) : String(e);
      if (!base.includes("sqlPreview=") || !base.includes("paramsCount=")) {
        e.message = (base + suffix).slice(0, 1800);
      }
    } catch {
      // ignore
    }

    throw e;
  }
}

function optNumber(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// --- NEW: null-safe date parser for timestamptz (returns ISO string or null)
function safeParseDateIso(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const d = new Date(raw);
  if (!Number.isFinite(d.getTime())) return null;
  return d.toISOString();
}

function avgFromFiniteNumbers(values) {
  const nums = (values || [])
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n));
  if (!nums.length) return null;
  const sum = nums.reduce((a, b) => a + b, 0);
  const avg = sum / nums.length;
  return Number.isFinite(avg) ? avg : null;
}

function maxDateIso(values) {
  let bestMs = -1;
  let bestIso = null;
  for (const v of values || []) {
    const iso = safeParseDateIso(v);
    if (!iso) continue;
    const ms = new Date(iso).getTime();
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms;
      bestIso = iso;
    }
  }
  return bestIso;
}

export async function insertRunCreators(
  creatorsWithUrls,
  runId,
  workspaceId,
  platform,
  creatorIdMap,
) {
  if (!Array.isArray(creatorsWithUrls) || creatorsWithUrls.length === 0) {
    return;
  }

  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("insertRunCreators: workspaceId is required");
  }

  // Legacy clean-up: rows without creator_id can't be safely deduped / merged later.
  await sqlObserved(
    `DELETE FROM run_creators WHERE run_id = $1 AND workspace_id = $2 AND creator_id IS NULL`,
    [runId, wid],
    "delete_legacy_run_creators_without_creator_id",
  );

  const skipped = [];

  const BATCH = 1000;
  for (let i = 0; i < creatorsWithUrls.length; i += BATCH) {
    const part = creatorsWithUrls.slice(i, i + BATCH);
    const values = [];
    const params = [];
    let p = 1;

    for (const c of part) {
      const usernameRaw = String(c.username || "")
        .trim()
        .replace(/^@/, "");
      if (!usernameRaw) continue;

      const creatorId = creatorIdMap?.get?.(usernameRaw.toLowerCase()) || null;
      if (!creatorId) {
        skipped.push(usernameRaw);
        continue;
      }

      const latestPosts = Array.isArray(c.latestPosts) ? c.latestPosts : [];

      // ✅ A) latest_post_date: null-safe, no manual string building
      const latestPostDateIso = maxDateIso(
        latestPosts.map((p) => p?.timestamp),
      );

      // ✅ C) avg_*: prefer explicit aggregation if provided; otherwise compute from valid values only
      const aggCount = Number(c?._agg?.count);
      const aggLikes = Number(c?._agg?.likes);
      const aggComments = Number(c?._agg?.comments);

      const avgLikesFromAgg =
        Number.isFinite(aggCount) && aggCount > 0 && Number.isFinite(aggLikes)
          ? aggLikes / aggCount
          : null;
      const avgCommentsFromAgg =
        Number.isFinite(aggCount) &&
        aggCount > 0 &&
        Number.isFinite(aggComments)
          ? aggComments / aggCount
          : null;

      const avgLikes = Number.isFinite(avgLikesFromAgg)
        ? avgLikesFromAgg
        : avgFromFiniteNumbers(latestPosts.map((p) => p?.likesCount));

      const avgComments = Number.isFinite(avgCommentsFromAgg)
        ? avgCommentsFromAgg
        : avgFromFiniteNumbers(latestPosts.map((p) => p?.commentsCount));

      const followersCount = optNumber(c.followersCount);
      const followsCount = optNumber(c.followsCount);
      const postsCount = optNumber(c.postsCount);
      const relatedPostsCount = latestPosts.length ? latestPosts.length : null;

      // For thumbnail, prefer first item (usually newest) but allow null
      const latestThumb = latestPosts?.[0]?.displayUrl || null;

      values.push(
        `($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++})`,
      );
      params.push(
        runId,
        wid,
        creatorId,
        platform,
        usernameRaw,
        c.fullName || null,
        c.biography || null,
        followersCount,
        followsCount,
        postsCount,
        c.profilePicUrlHD || c.profilePicUrl || null,
        c.externalUrl || null,
        latestPostDateIso,
        latestThumb,
        avgLikes,
        avgComments,
        relatedPostsCount,
      );
    }

    if (values.length === 0) {
      continue;
    }

    const sqlText = `INSERT INTO run_creators (
      run_id,
      workspace_id,
      creator_id,
      platform,
      username,
      full_name,
      biography,
      followers_count,
      follows_count,
      posts_count,
      profile_image_url,
      external_url,
      latest_post_date,
      latest_post_thumbnail_url,
      avg_likes,
      avg_comments,
      related_posts_count
    ) VALUES ${values.join(",")}
    ON CONFLICT (run_id, creator_id) WHERE creator_id IS NOT NULL
    DO UPDATE SET
      workspace_id = EXCLUDED.workspace_id,
      platform = EXCLUDED.platform,
      username = EXCLUDED.username,
      full_name = EXCLUDED.full_name,
      biography = EXCLUDED.biography,
      followers_count = EXCLUDED.followers_count,
      follows_count = EXCLUDED.follows_count,
      posts_count = EXCLUDED.posts_count,
      profile_image_url = EXCLUDED.profile_image_url,
      external_url = EXCLUDED.external_url,
      latest_post_date = EXCLUDED.latest_post_date,
      latest_post_thumbnail_url = EXCLUDED.latest_post_thumbnail_url,
      avg_likes = EXCLUDED.avg_likes,
      avg_comments = EXCLUDED.avg_comments,
      related_posts_count = EXCLUDED.related_posts_count`;

    await sqlObserved(sqlText, params, "insert_run_creators_batch");
  }

  if (skipped.length) {
    const sample = skipped.slice(0, 5).join(", ");
    throw new Error(
      `run_creators: creator_id を解決できない username がありました（${skipped.length}件。例: ${sample}）`,
    );
  }
}

export async function updateCreatorRelatedAggregates(workspaceId) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("updateCreatorRelatedAggregates: workspaceId is required");
  }

  try {
    await sql.transaction((txn) => [
      txn`UPDATE creators
           SET related_post_count = 0,
               avg_likes_related = NULL,
               avg_comments_related = NULL,
               avg_eng_related = NULL,
               eng_rate_related = NULL,
               avg_views_related = NULL,
               latest_related_posted_at = NULL
          WHERE workspace_id = ${wid}`,

      // ✅ 仕様:
      // - related_* 指標は platform + post_id で重複排除し、「最新 run」の値で集計する
      // - ✅ 必須仕様B: manual_register は related に混ぜない
      txn`UPDATE creators c
           SET related_post_count = agg.cnt,
               avg_likes_related = agg.avg_likes,
               avg_comments_related = agg.avg_comments,
               avg_eng_related = agg.avg_eng,
               eng_rate_related = CASE
                 WHEN c.followers_count IS NOT NULL AND c.followers_count > 0
                 THEN agg.avg_eng / c.followers_count
                 ELSE NULL
               END,
               avg_views_related = agg.avg_views,
               latest_related_posted_at = agg.latest_post_date
           FROM (
             WITH base AS (
               SELECT
                 COALESCE(rp.creator_id, c_owner.id) AS creator_id,
                 rp.platform,
                 rp.post_id,
                 rp.likes_count,
                 rp.comments_count,
                 rp.engagement_count,
                 rp.play_count,
                 rp.post_date,
                 rp.created_at AS post_created_at,
                 sr.created_at AS run_created_at,
                 rp.id AS run_post_row_id
               FROM run_posts rp
               INNER JOIN search_runs sr ON sr.id = rp.run_id
               LEFT JOIN creators c_owner
                 ON c_owner.workspace_id = rp.workspace_id
                AND LOWER(COALESCE(c_owner.platform, '')) = LOWER(COALESCE(rp.platform, ''))
                AND LOWER(TRIM(LEADING '@' FROM COALESCE(c_owner.username, ''))) =
                    LOWER(TRIM(LEADING '@' FROM COALESCE(rp.owner_username, '')))
               WHERE COALESCE(rp.creator_id, c_owner.id) IS NOT NULL
                 AND rp.deleted_at IS NULL
                 AND rp.media_status = 'kept'
                 AND rp.platform IS NOT NULL
                 AND rp.post_id IS NOT NULL
                 AND rp.post_id <> ''
                 AND sr.search_type <> 'manual_register'
                 AND rp.workspace_id = ${wid}
                 AND sr.workspace_id = ${wid}
             ),
             latest AS (
               SELECT DISTINCT ON (creator_id, platform, post_id)
                 creator_id,
                 platform,
                 post_id,
                 likes_count,
                 comments_count,
                 engagement_count,
                 play_count,
                 post_date
               FROM base
               ORDER BY creator_id, platform, post_id,
                        run_created_at DESC NULLS LAST,
                        post_created_at DESC NULLS LAST,
                        run_post_row_id DESC
             )
             SELECT
               creator_id,
               COUNT(*) AS cnt,
               AVG(likes_count) AS avg_likes,
               AVG(comments_count) AS avg_comments,
               AVG(
                 CASE
                   WHEN engagement_count IS NOT NULL THEN engagement_count
                   WHEN likes_count IS NULL AND comments_count IS NULL THEN NULL
                   ELSE COALESCE(likes_count, 0) + COALESCE(comments_count, 0)
                 END
               ) AS avg_eng,
               AVG(play_count) AS avg_views,
               MAX(post_date) AS latest_post_date
             FROM latest
             GROUP BY creator_id
           ) agg
           WHERE c.id = agg.creator_id
             AND c.workspace_id = ${wid}`,
    ]);
  } catch (aggError) {
    // --- NEW: transaction は sqlPreview を取りにくいので label だけ必ず付与
    try {
      aggError.sqlLabel = "update_creator_related_aggregates_transaction";
    } catch {
      // ignore
    }
    console.error("Failed to update creator related aggregates", aggError);
    throw aggError;
  }
}

// Targeted version for manual runs (keeps updates fast and avoids touching all creators)
export async function updateCreatorRelatedAggregatesForCreatorIds(
  workspaceId,
  creatorIds,
) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error(
      "updateCreatorRelatedAggregatesForCreatorIds: workspaceId is required",
    );
  }

  const ids = Array.isArray(creatorIds)
    ? creatorIds
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n) && n > 0)
    : [];

  const unique = Array.from(new Set(ids));
  if (!unique.length) {
    return;
  }

  try {
    await sql.transaction((txn) => [
      txn`UPDATE creators
            SET related_post_count = 0,
                avg_likes_related = NULL,
                avg_comments_related = NULL,
                avg_eng_related = NULL,
                eng_rate_related = NULL,
                avg_views_related = NULL,
                latest_related_posted_at = NULL
          WHERE workspace_id = ${wid} AND id = ANY(${unique})`,

      txn`UPDATE creators c
            SET related_post_count = agg.cnt,
                avg_likes_related = agg.avg_likes,
                avg_comments_related = agg.avg_comments,
                avg_eng_related = agg.avg_eng,
                eng_rate_related = CASE
                  WHEN c.followers_count IS NOT NULL AND c.followers_count > 0
                  THEN agg.avg_eng / c.followers_count
                  ELSE NULL
                END,
                avg_views_related = agg.avg_views,
                latest_related_posted_at = agg.latest_post_date
           FROM (
             WITH base AS (
               SELECT
                 COALESCE(rp.creator_id, c_owner.id) AS creator_id,
                 rp.platform,
                 rp.post_id,
                 rp.likes_count,
                 rp.comments_count,
                 rp.engagement_count,
                 rp.play_count,
                 rp.post_date,
                 rp.created_at AS post_created_at,
                 sr.created_at AS run_created_at,
                 rp.id AS run_post_row_id
               FROM run_posts rp
               INNER JOIN search_runs sr ON sr.id = rp.run_id
               LEFT JOIN creators c_owner
                 ON c_owner.workspace_id = rp.workspace_id
                AND LOWER(COALESCE(c_owner.platform, '')) = LOWER(COALESCE(rp.platform, ''))
                AND LOWER(TRIM(LEADING '@' FROM COALESCE(c_owner.username, ''))) =
                    LOWER(TRIM(LEADING '@' FROM COALESCE(rp.owner_username, '')))
               WHERE (rp.creator_id = ANY(${unique}) OR c_owner.id = ANY(${unique}))
                 AND rp.deleted_at IS NULL
                 AND rp.media_status = 'kept'
                 AND rp.platform IS NOT NULL
                 AND rp.post_id IS NOT NULL
                 AND rp.post_id <> ''
                 AND sr.search_type <> 'manual_register'
                 AND rp.workspace_id = ${wid}
                 AND sr.workspace_id = ${wid}
             ),
             latest AS (
               SELECT DISTINCT ON (creator_id, platform, post_id)
                 creator_id,
                 platform,
                 post_id,
                 likes_count,
                 comments_count,
                 engagement_count,
                 play_count,
                 post_date
               FROM base
               ORDER BY creator_id, platform, post_id,
                        run_created_at DESC NULLS LAST,
                        post_created_at DESC NULLS LAST,
                        run_post_row_id DESC
             )
             SELECT
               creator_id,
               COUNT(*) AS cnt,
               AVG(likes_count) AS avg_likes,
               AVG(comments_count) AS avg_comments,
               AVG(
                 CASE
                   WHEN engagement_count IS NOT NULL THEN engagement_count
                   WHEN likes_count IS NULL AND comments_count IS NULL THEN NULL
                   ELSE COALESCE(likes_count, 0) + COALESCE(comments_count, 0)
                 END
               ) AS avg_eng,
               AVG(play_count) AS avg_views,
               MAX(post_date) AS latest_post_date
             FROM latest
             GROUP BY creator_id
           ) agg
           WHERE c.id = agg.creator_id
             AND c.workspace_id = ${wid}
             AND c.id = ANY(${unique})`,
    ]);
  } catch (aggError) {
    try {
      aggError.sqlLabel =
        "update_creator_related_aggregates_for_creator_ids_transaction";
    } catch {
      // ignore
    }
    console.error(
      "Failed to update creator related aggregates (targeted)",
      aggError,
    );
    throw aggError;
  }
}
