import { normalizeBase } from "../utils/validation";

export function mapXItemsToPosts(
  items,
  requestedUsername,
  hostedProfileImageUrl,
) {
  const normalizedRequested = normalizeBase(requestedUsername, { lower: true });

  const out = [];
  for (const it of items || []) {
    const author = it?.author || it?.user || {};

    let handle =
      author.userName ||
      author.username ||
      author.screenName ||
      author.screen_name ||
      author.handle ||
      "";

    const url =
      it.Url ||
      it.URL ||
      it.url ||
      it.tweetUrl ||
      it.link ||
      it.permalink ||
      "";

    if (!handle && url) {
      const m = /https?:\/\/(?:twitter\.com|x\.com)\/([^\/]+)\//i.exec(
        String(url),
      );
      if (m && m[1]) handle = m[1];
    }

    const normalizedHandle = normalizeBase(handle, { lower: true });
    if (!normalizedHandle || normalizedHandle !== normalizedRequested) {
      continue;
    }

    const idRaw =
      it.id ||
      it.tweetId ||
      it.id_str ||
      (url ? String(url).split("/").filter(Boolean).pop() : null) ||
      null;
    const postId = idRaw ? String(idRaw) : null;
    if (!postId) continue;

    const postUrl =
      url ||
      `https://x.com/${encodeURIComponent(normalizedRequested)}/status/${encodeURIComponent(postId)}`;

    const text = it.text || it.fullText || it.full_text || "";
    const tsRaw = it.createdAt || it.created_at || it.created || null;

    const likeCount = Number(it.likeCount || it.favorite_count || 0) || 0;
    const replyCount = Number(it.replyCount || it.reply_count || 0) || 0;
    const viewCount = Number(it.viewCount || it.view_count || 0) || 0;
    const retweetCount = Number(it.retweetCount || it.retweet_count || 0) || 0;
    const quoteCount = Number(it.quoteCount || it.quote_count || 0) || 0;

    const media0 = Array.isArray(it.media)
      ? it.media[0]
      : Array.isArray(it.medias)
        ? it.medias[0]
        : null;

    const mediaThumb =
      (typeof media0 === "string" ? media0 : null) ||
      media0?.mediaUrl ||
      media0?.media_url ||
      media0?.url ||
      media0?.thumbnailUrl ||
      media0?.thumbnail_url ||
      media0?.preview_image_url ||
      media0?.media_url_https ||
      null;

    const lang = it.lang || it.postLang || null;

    out.push({
      postId,
      ownerUsername: normalizedRequested,
      ownerFullName: author.name || author.displayName || null,
      postCaption: text,
      postDate: tsRaw,
      likesCount: likeCount,
      commentsCount: replyCount,
      playCount: viewCount,
      retweetCount,
      quoteCount,
      thumbnailUrl: mediaThumb,
      displayUrl: mediaThumb,
      postUrl,
      profileImageUrl: hostedProfileImageUrl || null,
      postLang: lang,
      sourcePlatform: "x",
    });

    if (out.length >= 5) break;
  }

  return out;
}
