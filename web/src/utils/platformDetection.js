export function detectPlatform(posts) {
  if (!Array.isArray(posts) || !posts[0]) {
    return "instagram";
  }

  const firstPost = posts[0];
  const url = String(firstPost.postUrl || firstPost.url || "");

  // NOTE: 判定順が重要
  // playCount は TikTok 以外でも存在しうる（DB経由の整形データなど）ため、
  // URL / sourcePlatform を優先して誤判定を防ぐ。

  const isYouTube =
    firstPost.sourcePlatform === "youtube" ||
    url.includes("youtube.com") ||
    url.includes("youtu.be");

  const isX =
    firstPost.sourcePlatform === "x" ||
    url.includes("twitter.com") ||
    url.includes("x.com");

  const isTikTok =
    firstPost.sourcePlatform === "tiktok" || url.includes("tiktok.com");

  if (isYouTube) return "youtube";
  if (isX) return "x";
  if (isTikTok) return "tiktok";
  return "instagram";
}
