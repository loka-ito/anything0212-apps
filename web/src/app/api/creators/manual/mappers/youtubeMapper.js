import { safePositiveNumber } from "../utils/validation";

function optFiniteInt(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function parseRelativeAgoToIso(s, baseDate) {
  const text = String(s || "").toLowerCase();
  // e.g. "19 hours ago", "2 days ago", "Streamed 3 weeks ago"
  const m = text.match(
    /(\d+)\s*(second|minute|hour|day|week|month|year)s?\s*ago/,
  );
  if (!m) return null;
  const count = Number(m[1]);
  if (!Number.isFinite(count) || count < 0) return null;

  const unit = m[2];
  const multMs =
    unit === "second"
      ? 1000
      : unit === "minute"
        ? 60 * 1000
        : unit === "hour"
          ? 60 * 60 * 1000
          : unit === "day"
            ? 24 * 60 * 60 * 1000
            : unit === "week"
              ? 7 * 24 * 60 * 60 * 1000
              : unit === "month"
                ? 30 * 24 * 60 * 60 * 1000
                : unit === "year"
                  ? 365 * 24 * 60 * 60 * 1000
                  : null;

  if (!multMs) return null;
  const base = baseDate ? new Date(baseDate) : null;
  if (!base || !Number.isFinite(base.getTime())) return null;
  // ✅ 必須仕様: 相対時刻の基準は search_runs.created_at（runCreatedAt）
  const d = new Date(base.getTime() - count * multMs);
  if (!Number.isFinite(d.getTime())) return null;
  return d.toISOString();
}

function normalizeYouTubePostDate(raw, { baseDate }) {
  if (raw === null || raw === undefined || raw === "") return null;
  // Pass through Date/number where possible
  if (raw instanceof Date) {
    if (!Number.isFinite(raw.getTime())) return null;
    return raw.toISOString();
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    if (!Number.isFinite(d.getTime())) return null;
    return d.toISOString();
  }

  const s = String(raw).trim();
  if (!s) return null;

  // Try absolute date first
  const d = new Date(s);
  if (Number.isFinite(d.getTime())) {
    return d.toISOString();
  }

  // Fallback: relative "X hours ago"
  return parseRelativeAgoToIso(s, baseDate);
}

export function mapYouTubeChannelItemsToPosts(
  items,
  about,
  ownerUsername,
  hostedProfileImageUrl,
  runCreatedAt,
) {
  const out = [];
  const owner = String(ownerUsername || "").replace(/^@/, "");
  const baseDate = runCreatedAt ? new Date(runCreatedAt) : null;

  for (const it of items || []) {
    const vid =
      it.videoId || it.id || it.VideoId || it.video_id || it.video?.id || null;
    const postId = vid ? String(vid) : null;
    if (!postId) continue;

    const postUrl =
      it.url ||
      it.videoUrl ||
      it.PageURL ||
      it.pageUrl ||
      (postId
        ? `https://www.youtube.com/watch?v=${encodeURIComponent(postId)}`
        : null);

    const postDateRaw =
      it.publishDate ||
      it.publishedAt ||
      it.published ||
      it.uploadDate ||
      it.date ||
      it.publishedDate ||
      it.timestamp ||
      null;

    const postDate = normalizeYouTubePostDate(postDateRaw, { baseDate });

    const title = it.title || it.videoTitle || it.name || null;

    // ✅ 欠損を 0 扱いしない（欠損/parse不能は null に寄せる）
    const likesRaw = it.likeCount ?? it.likes ?? null;
    const commentsRaw = it.commentCount ?? it.commentsCount ?? null;
    const viewsRaw = it.viewCount ?? it.views ?? it.playCount ?? null;

    const likes = optFiniteInt(likesRaw);
    const comments = optFiniteInt(commentsRaw);
    const views = optFiniteInt(viewsRaw);

    const thumb =
      it.thumbnailUrl ||
      it.thumbnail ||
      it.thumbnail_url ||
      (postId ? `https://i.ytimg.com/vi/${postId}/hqdefault.jpg` : null);

    out.push({
      postId,
      ownerUsername: owner,
      ownerFullName: about?.channelName || about?.channelTitle || null,
      postCaption: title,
      postText: it.description || it.text || null,
      postDate,
      likesCount: likes,
      commentsCount: comments,
      playCount: views,
      thumbnailUrl: thumb,
      displayUrl: thumb,
      postUrl,
      profileImageUrl: hostedProfileImageUrl || null,
      numberOfSubscribers: safePositiveNumber(
        about?.channelSubscriberCount ||
          about?.subscriberCount ||
          it?.numberOfSubscribers,
      ),
      sourcePlatform: "youtube",
    });

    if (out.length >= 5) break;
  }

  return out;
}
