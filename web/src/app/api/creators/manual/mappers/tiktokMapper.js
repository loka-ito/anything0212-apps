import { normalizeBase } from "../utils/validation";

export function mapTikTokItemsToPosts(
  items,
  requestedUsername,
  hostedProfileImageUrl,
) {
  const normalizedRequested = normalizeBase(requestedUsername, { lower: true });

  const out = [];
  for (const it of items || []) {
    const author = it.authorMeta || it.author || it.user || {};
    const uname =
      author.name ||
      author.uniqueId ||
      author.username ||
      it.authorUsername ||
      "";

    const normalizedUname = normalizeBase(uname, { lower: true });
    if (!normalizedUname || normalizedUname !== normalizedRequested) {
      continue;
    }

    const postId = it.id ? String(it.id) : null;
    if (!postId) continue;

    const cover =
      it.videoMeta?.coverUrl ||
      it.cover ||
      it.video?.cover ||
      it.video?.originCover ||
      null;

    const postUrl =
      it.webVideoUrl ||
      it.shareUrl ||
      it.url ||
      `https://www.tiktok.com/@${encodeURIComponent(normalizedRequested)}/video/${encodeURIComponent(postId)}`;

    const tsRaw = it.createTimeISO || it.createTime || it.timestamp || null;

    const diggCount =
      Number(it.diggCount || it.likesCount || it.stats?.diggCount || 0) || 0;
    const commentCount =
      Number(it.commentCount || it.stats?.commentCount || 0) || 0;
    const playCount = Number(it.playCount || it.stats?.playCount || 0) || 0;
    const collectCount =
      Number(it.collectCount || it.stats?.collectCount || 0) || 0;

    out.push({
      postId,
      ownerUsername: normalizedRequested,
      ownerFullName: author.nickName || author.nickname || null,
      postCaption: it.text || it.desc || null,
      postDate: tsRaw,
      likesCount: diggCount,
      commentsCount: commentCount,
      playCount,
      collectCount,
      thumbnailUrl: cover,
      displayUrl: cover,
      postUrl,
      profileImageUrl: hostedProfileImageUrl || null,
      sourcePlatform: "tiktok",
    });

    if (out.length >= 5) break;
  }

  return out;
}
