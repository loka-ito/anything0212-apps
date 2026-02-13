export function buildProfileUrl(platform, username) {
  const u = (username || "").trim();
  if (!u) return null;

  switch ((platform || "").toLowerCase()) {
    case "instagram":
      return `https://www.instagram.com/${u}/`;
    case "tiktok":
      return `https://www.tiktok.com/@${u}`;
    case "youtube":
      return `https://www.youtube.com/@${encodeURIComponent(u)}`;
    case "x":
      return `https://x.com/${u}`;
    default:
      return null;
  }
}

export function isBlockedInstagramCdnUrl(url) {
  const u = String(url || "");
  if (!u) return false;
  // Instagram CDN images are blocked by the browser in our context.
  // We intentionally do NOT render them; they must be hosted (e.g. Uploadcare) first.
  return (
    u.includes("cdninstagram.com") ||
    u.includes("fbcdn.net") ||
    u.includes("instagram.")
  );
}
