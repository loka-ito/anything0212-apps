import sql from "@/app/api/utils/sql";

export async function replaceLatest12PostsForCreator({
  workspaceId,
  creatorId,
  platform,
  posts,
}) {
  const wid = Number(workspaceId);
  const cid = Number(creatorId);
  const p = String(platform || "").toLowerCase();
  const src = Array.isArray(posts) ? posts : [];

  if (!wid || !cid || !p || src.length === 0) {
    return;
  }

  const rows = [];
  const seen = new Set();

  for (const post of src.slice(0, 12)) {
    const pid = post?.postId ? String(post.postId) : null;
    if (!pid) continue;
    const key = pid.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    rows.push({
      platformPostId: pid,
      ownerUsername: post?.ownerUsername || null,
      postCaption: post?.postCaption || "",
      postDate: post?.postDate ? new Date(post.postDate) : null,
      likes: post?.likesCount != null ? Number(post.likesCount) : null,
      comments: post?.commentsCount != null ? Number(post.commentsCount) : null,
      play: post?.playCount != null ? Number(post.playCount) : null,
      collect: post?.collectCount != null ? Number(post.collectCount) : null,
      thumbnail: post?.thumbnailUrl || post?.displayUrl || null,
      postUrl: post?.postUrl || null,
    });
  }

  if (rows.length === 0) {
    return;
  }

  await sql(
    `DELETE FROM latest12_posts WHERE workspace_id = $1 AND creator_id = $2`,
    [wid, cid],
  );

  const values = [];
  const params = [];
  let i = 1;
  for (const r of rows) {
    values.push(
      `($${i++},$${i++},$${i++},$${i++},$${i++},$${i++},$${i++},$${i++},$${i++},$${i++},$${i++},$${i++},$${i++})`,
    );
    params.push(
      wid,
      cid,
      p,
      r.platformPostId,
      r.ownerUsername,
      r.postCaption || null,
      r.postDate,
      r.likes,
      r.comments,
      r.play,
      r.collect,
      r.thumbnail,
      r.postUrl,
    );
  }

  await sql(
    `INSERT INTO latest12_posts (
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
       post_url = EXCLUDED.post_url`,
    params,
  );

  await sql(
    `UPDATE creators
     SET has_latest12 = true,
         latest12_fetched_at = now()
     WHERE workspace_id = $1 AND id = $2`,
    [wid, cid],
  );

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
         AVG(COALESCE(likes_count,0) + COALESCE(comments_count,0)) AS avg_eng,
         AVG(play_count) AS avg_views
       FROM latest12_posts
       WHERE workspace_id = $1 AND creator_id = $2
       GROUP BY creator_id
     ) agg
     WHERE c.id = agg.creator_id AND c.workspace_id = $1`,
    [wid, cid],
  );
}
