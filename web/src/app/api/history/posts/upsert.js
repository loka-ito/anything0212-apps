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

const toPgTimestamp = (value) => {
  if (value == null || value === "") {
    return null;
  }

  // already a Date
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value;
  }

  // number (seconds or ms)
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    return d;
  }

  const s = String(value).trim();
  if (!s) return null;

  // numeric string
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    const ms = n < 1e12 ? n * 1000 : n;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    return d;
  }

  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d;
};

function optFiniteInt(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function normalizeOwnerUsername(value) {
  return String(value || "")
    .trim()
    .replace(/^@/, "");
}

function resolveOwnerUsername(result) {
  if (!result || typeof result !== "object") return "";

  const candidates = [
    result.ownerUsername,
    result.channelUsername,
    result.username,
    result.handle,
    result.ownerHandle,
    result.channelName,
    result.channelId,
    result.ownerId,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeOwnerUsername(candidate);
    if (normalized) return normalized;
  }

  return "";
}

export async function upsertRunPosts(
  resultsWithUrls,
  runId,
  workspaceId,
  platform,
  creatorIdMap,
) {
  if (!Array.isArray(resultsWithUrls) || resultsWithUrls.length === 0) {
    return;
  }

  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("upsertRunPosts: workspaceId is required");
  }

  const BATCH = 1000;
  for (let i = 0; i < resultsWithUrls.length; i += BATCH) {
    const part = resultsWithUrls.slice(i, i + BATCH);
    const values = [];
    const params = [];
    let p = 1;

    for (const r of part) {
      const hashtagsArr = Array.isArray(r.hashtagsArray)
        ? r.hashtagsArray
        : Array.isArray(r.hashtags)
          ? r.hashtags
              .map((h) =>
                typeof h === "string" ? h : h?.text || h?.name || "",
              )
              .filter(Boolean)
          : typeof r.hashtags === "string" && r.hashtags.length
            ? r.hashtags.split(/,\s*/).filter(Boolean)
            : [];

      const owner = resolveOwnerUsername(r);
      const creatorId = owner
        ? creatorIdMap.get(owner.toLowerCase()) || null
        : null;

      // IMPORTANT: do NOT coerce missing metrics to 0; keep them NULL.
      const likesCount = optFiniteInt(r.likesCount);
      const commentsCount = optFiniteInt(r.commentsCount);
      const playCount = optFiniteInt(r.playCount ?? r.viewCount);
      const collectCount = optFiniteInt(r.collectCount);
      const duration = r.duration || null;
      const postText = r.postText || r.text || null;
      const subs = optFiniteInt(r.numberOfSubscribers);

      // X追加列（他platformは0/NULLでもOK）
      const retweetCount = optFiniteInt(
        r.retweetCount ?? r.shareCount ?? r.retweet_count,
      );
      const quoteCount = optFiniteInt(r.quoteCount ?? r.quote_count);
      const postLang = r.postLang || r.lang || r.textLanguage || null;

      values.push(
        `($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++})`,
      );
      params.push(
        wid,
        runId,
        platform,
        r.postId || null,
        owner || null,
        r.ownerFullName || null,
        r.postCaption || null,
        toPgTimestamp(r.postDate),
        likesCount,
        commentsCount,
        playCount,
        collectCount,
        hashtagsArr.length ? hashtagsArr : null,
        r.musicName || null,
        r.postUrl || null,
        r.thumbnailUrl || r.displayUrl || null,
        r.profileImageUrl || null,
        r.isSponsored ? true : false,
        r.locationName || null,
        creatorId,
        duration,
        postText,
        subs,
        retweetCount,
        quoteCount,
        postLang,
      );
    }

    const sqlText = `INSERT INTO run_posts (
      workspace_id, run_id, platform, post_id, owner_username, owner_full_name, post_caption, post_date,
      likes_count, comments_count, play_count, collect_count, hashtags, music_name,
      post_url, thumbnail_url, profile_image_url, is_sponsored, location_name, creator_id,
      duration, post_text, channel_subscribers_count,
      retweet_count, quote_count, post_lang
    ) VALUES ${values.join(",")}
    ON CONFLICT (run_id, platform, post_id) DO UPDATE SET
      workspace_id = EXCLUDED.workspace_id,
      owner_username = EXCLUDED.owner_username,
      owner_full_name = EXCLUDED.owner_full_name,
      post_caption = EXCLUDED.post_caption,
      post_date = EXCLUDED.post_date,
      likes_count = EXCLUDED.likes_count,
      comments_count = EXCLUDED.comments_count,
      play_count = EXCLUDED.play_count,
      collect_count = EXCLUDED.collect_count,
      hashtags = EXCLUDED.hashtags,
      music_name = EXCLUDED.music_name,
      post_url = EXCLUDED.post_url,
      thumbnail_url = EXCLUDED.thumbnail_url,
      profile_image_url = EXCLUDED.profile_image_url,
      is_sponsored = EXCLUDED.is_sponsored,
      location_name = EXCLUDED.location_name,
      creator_id = EXCLUDED.creator_id,
      duration = EXCLUDED.duration,
      post_text = EXCLUDED.post_text,
      channel_subscribers_count = EXCLUDED.channel_subscribers_count,
      retweet_count = EXCLUDED.retweet_count,
      quote_count = EXCLUDED.quote_count,
      post_lang = EXCLUDED.post_lang,
      deleted_at = NULL,
      media_status = 'kept',
      media_deleted_at = NULL
    RETURNING id, platform, post_id, creator_id`;

    const upserted = await sqlObserved(
      sqlText,
      params,
      "upsert_run_posts_batch",
    );

    if (upserted.length) {
      const csValues = [];
      const csParams = [];
      let cp = 1;
      for (const row of upserted) {
        csValues.push(`($${cp++}, $${cp++}, $${cp++})`);
        csParams.push(row.id, runId, wid);
      }
      const csSql = `INSERT INTO content_sources (content_id, source_id, workspace_id)
                     VALUES ${csValues.join(",")}
                     ON CONFLICT DO NOTHING`;
      await sqlObserved(
        csSql,
        csParams,
        "insert_content_sources_for_run_posts",
      );
    }
  }
}

export async function fallbackUpsertPosts(results, runId, workspaceId) {
  const wid = Number(workspaceId);
  if (!runId || !Array.isArray(results) || results.length === 0) {
    return;
  }
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("fallbackUpsertPosts: workspaceId is required");
  }

  let totalForRun = 0;
  try {
    const rows = await sql(
      `SELECT COUNT(*)::bigint AS total FROM run_posts WHERE run_id = $1 AND workspace_id = $2`,
      [runId, wid],
    );
    totalForRun = Number(rows[0]?.total || 0);
  } catch (checkErr) {
    console.error("Failed to check run_posts count for run", runId, checkErr);
  }

  if (totalForRun > 0) {
    return;
  }

  console.warn(
    "run_posts is empty for runId, running fallback per-row insert",
    runId,
  );

  for (const r of results) {
    try {
      const hashtagsArr = Array.isArray(r.hashtagsArray)
        ? r.hashtagsArray
        : Array.isArray(r.hashtags)
          ? r.hashtags
              .map((h) =>
                typeof h === "string" ? h : h?.text || h?.name || "",
              )
              .filter(Boolean)
          : typeof r.hashtags === "string" && r.hashtags.length
            ? r.hashtags.split(/,\s*/).filter(Boolean)
            : [];

      const likesCount = optFiniteInt(r.likesCount);
      const commentsCount = optFiniteInt(r.commentsCount);
      const playCount = optFiniteInt(r.playCount ?? r.viewCount);
      const collectCount = optFiniteInt(r.collectCount);
      const duration = r.duration || null;
      const postText = r.postText || r.text || null;
      const subs = optFiniteInt(r.numberOfSubscribers);

      const retweetCount = optFiniteInt(
        r.retweetCount ?? r.shareCount ?? r.retweet_count,
      );
      const quoteCount = optFiniteInt(r.quoteCount ?? r.quote_count);
      const postLang = r.postLang || r.lang || r.textLanguage || null;

      await sqlObserved(
        `INSERT INTO run_posts (
           workspace_id, run_id, platform, post_id, owner_username, owner_full_name, post_caption, post_date,
           likes_count, comments_count, play_count, collect_count, hashtags, music_name,
           post_url, thumbnail_url, profile_image_url, is_sponsored, location_name,
           duration, post_text, channel_subscribers_count,
           retweet_count, quote_count, post_lang
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8,
           $9, $10, $11, $12, $13, $14,
           $15, $16, $17, $18, $19,
           $20, $21, $22,
           $23, $24, $25
         )
         ON CONFLICT (run_id, platform, post_id) DO UPDATE SET
           workspace_id = EXCLUDED.workspace_id,
           owner_username = EXCLUDED.owner_username,
           owner_full_name = EXCLUDED.owner_full_name,
           post_caption = EXCLUDED.post_caption,
           post_date = EXCLUDED.post_date,
           likes_count = EXCLUDED.likes_count,
           comments_count = EXCLUDED.comments_count,
           play_count = EXCLUDED.play_count,
           collect_count = EXCLUDED.collect_count,
           hashtags = EXCLUDED.hashtags,
           music_name = EXCLUDED.music_name,
           post_url = EXCLUDED.post_url,
           thumbnail_url = EXCLUDED.thumbnail_url,
           profile_image_url = EXCLUDED.profile_image_url,
           is_sponsored = EXCLUDED.is_sponsored,
           location_name = EXCLUDED.location_name,
           duration = EXCLUDED.duration,
           post_text = EXCLUDED.post_text,
           channel_subscribers_count = EXCLUDED.channel_subscribers_count,
           retweet_count = EXCLUDED.retweet_count,
           quote_count = EXCLUDED.quote_count,
           post_lang = EXCLUDED.post_lang,
           deleted_at = NULL,
           media_status = 'kept',
           media_deleted_at = NULL`,
        [
          wid,
          runId,
          (r.sourcePlatform || "instagram").toLowerCase(),
          r.postId || null,
          resolveOwnerUsername(r) || null,
          r.ownerFullName || null,
          r.postCaption || null,
          toPgTimestamp(r.postDate),
          likesCount,
          commentsCount,
          playCount,
          collectCount,
          hashtagsArr.length ? hashtagsArr : null,
          r.musicName || null,
          r.postUrl || null,
          r.thumbnailUrl || r.displayUrl || null,
          r.profileImageUrl || null,
          r.isSponsored ? true : false,
          r.locationName || null,
          duration,
          postText,
          subs,
          retweetCount,
          quoteCount,
          postLang,
        ],
        "fallback_insert_run_post_per_row",
      );
    } catch (rowErr) {
      console.error(
        "Fallback upsert into run_posts failed for postId=",
        r.postId,
        rowErr,
      );
    }
  }

  // fallback で入った投稿も content_sources に紐付ける（verify_posts の観測に必須）
  try {
    await sqlObserved(
      `INSERT INTO content_sources (content_id, source_id, workspace_id)
       SELECT rp.id, $1, $2
       FROM run_posts rp
       WHERE rp.run_id = $1 AND rp.workspace_id = $2
       ON CONFLICT DO NOTHING`,
      [runId, wid],
      "fallback_backfill_content_sources",
    );
  } catch (linkErr) {
    console.error("Failed to backfill content_sources for run", runId, linkErr);
  }
}
