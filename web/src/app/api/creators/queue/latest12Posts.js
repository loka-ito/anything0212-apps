import sql from "@/app/api/utils/sql";

export async function replaceLatest12Posts({
  workspaceId,
  creatorId,
  platform,
  latestPosts,
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("replaceLatest12Posts: workspaceId is required");
  }

  const rows = Array.isArray(latestPosts) ? latestPosts.slice(0, 12) : [];
  if (rows.length === 0) {
    throw new Error("Latest12投稿が取得できませんでした。");
  }

  const mapped = [];
  for (const lp of rows) {
    const shortcode = lp.shortcode || lp.shortCode || null;
    const baseId = lp.postId || lp.id || shortcode || null;
    const platformPostId = baseId ? String(baseId) : null;
    if (!platformPostId) continue;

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
      lp.displayUrl ||
      lp.thumbnailUrl ||
      lp.display_hosted_url ||
      (Array.isArray(lp.imageUrls) && lp.imageUrls[0]) ||
      null;
    const postUrl =
      lp.postUrl ||
      lp.url ||
      (shortcode ? `https://www.instagram.com/p/${shortcode}/` : null);

    mapped.push({
      workspaceId: wid,
      creatorId,
      platform,
      platformPostId,
      ownerUsername: lp.ownerUsername || null,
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

  if (mapped.length === 0) {
    throw new Error("Latest12投稿のIDが取得できませんでした。");
  }

  // delete then insert/upsert
  const values = [];
  const params = [];
  let p = 1;
  for (const row of mapped) {
    values.push(
      `($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++})`,
    );
    params.push(
      row.workspaceId,
      row.creatorId,
      row.platform,
      row.platformPostId,
      row.ownerUsername,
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

  await sql.transaction((txn) => [
    txn`DELETE FROM latest12_posts WHERE workspace_id = ${wid} AND creator_id = ${creatorId}`,
    txn(insertSql, params),
  ]);

  return { insertedCount: mapped.length };
}

export async function updateLatest12Aggregates(workspaceId, creatorId) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("updateLatest12Aggregates: workspaceId is required");
  }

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
       WHERE workspace_id = $1 AND creator_id = $2
       GROUP BY creator_id
     ) agg
     WHERE c.workspace_id = $1 AND c.id = agg.creator_id`,
    [wid, creatorId],
  );
}
