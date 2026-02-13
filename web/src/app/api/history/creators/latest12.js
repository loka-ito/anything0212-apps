import sql from "@/app/api/utils/sql";

export async function upsertLatest12Posts(
  creatorsWithUrls,
  workspaceId,
  platform,
  creatorIdMap,
) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("upsertLatest12Posts: workspaceId is required");
  }

  if (
    platform !== "instagram" ||
    !Array.isArray(creatorsWithUrls) ||
    creatorsWithUrls.length === 0
  ) {
    return;
  }

  const latestRows = [];
  const creatorIdsForLatest = new Set();

  for (const c of creatorsWithUrls) {
    const usernameRaw = (c.username || "").trim();
    if (!usernameRaw) continue;
    const creatorId = creatorIdMap.get(usernameRaw.toLowerCase());
    if (!creatorId) continue;

    const rawLatest = Array.isArray(c.latestPosts)
      ? c.latestPosts.slice(0, 12)
      : [];
    if (!rawLatest.length) continue;

    creatorIdsForLatest.add(creatorId);

    for (const lp of rawLatest) {
      const baseId = lp.postId || lp.id || lp.shortcode || lp.shortCode || null;
      if (!baseId) continue;
      const platformPostId = String(baseId);

      const postDate = lp.timestamp
        ? new Date(lp.timestamp)
        : lp.postDate
          ? new Date(lp.postDate)
          : null;
      const likes = Number(lp.likesCount || 0) || 0;
      const comments = Number(lp.commentsCount || 0) || 0;
      const play = Number(lp.playCount || 0) || 0;
      const collect = Number(lp.collectCount || 0) || 0;
      const thumbnail =
        lp.displayUrl || lp.thumbnailUrl || lp.display_hosted_url || null;
      const postUrl =
        lp.postUrl ||
        lp.url ||
        (lp.shortcode || lp.shortCode
          ? `https://www.instagram.com/p/${lp.shortcode || lp.shortCode}/`
          : null);

      latestRows.push({
        creatorId,
        platformPostId,
        ownerUsername: lp.ownerUsername || usernameRaw,
        postCaption: lp.postCaption || "",
        postDate,
        likes,
        comments,
        play,
        collect,
        thumbnail,
        postUrl,
      });
    }
  }

  if (latestRows.length === 0) {
    return;
  }

  const creatorIdsArr = Array.from(creatorIdsForLatest);

  // Clear existing latest12_posts for these creators
  await sql(
    `DELETE FROM latest12_posts WHERE workspace_id = $1 AND creator_id = ANY($2)`,
    [wid, creatorIdsArr],
  );

  // Batch insert
  const values = [];
  const params = [];
  let p = 1;
  for (const row of latestRows) {
    values.push(
      `($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++})`,
    );
    params.push(
      wid,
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

  const latestSql = `INSERT INTO latest12_posts (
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

  await sql(latestSql, params);

  // Update creator flags
  await sql(
    `UPDATE creators
     SET has_latest12 = true,
         latest12_fetched_at = now()
     WHERE workspace_id = $1 AND id = ANY($2)`,
    [wid, creatorIdsArr],
  );

  // Update aggregates based on latest12
  await sql(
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
       WHERE workspace_id = $1 AND creator_id = ANY($2)
       GROUP BY creator_id
     ) agg
     WHERE c.id = agg.creator_id AND c.workspace_id = $1`,
    [wid, creatorIdsArr],
  );
}
