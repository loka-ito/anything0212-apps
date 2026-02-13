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

export function safeNumber(value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

export function formatInt(value) {
  const n = safeNumber(value);
  if (n === null) return "—";
  try {
    return Math.round(n).toLocaleString();
  } catch {
    return String(Math.round(n));
  }
}

export function formatAvgInt(postCount, value) {
  const count = Number(postCount || 0);
  const n = safeNumber(value);
  if (count <= 0 || n === null) return "—";
  return formatInt(n);
}

export function formatRatePercent(postCount, rateRatio) {
  const count = Number(postCount || 0);
  const n = safeNumber(rateRatio);
  if (count <= 0 || n === null) return "—";

  const pct = n * 100;
  if (!Number.isFinite(pct)) return "—";
  return `${pct.toFixed(2)}%`;
}

export function formatFfRatioPercent(followersCount, followsCount) {
  const followers = safeNumber(followersCount);
  const follows = safeNumber(followsCount);
  if (followers === null || follows === null) return "—";
  if (followers <= 0) return "—";

  const pct = (follows / followers) * 100;
  if (!Number.isFinite(pct)) return "—";
  return `${pct.toFixed(2)}%`;
}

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
