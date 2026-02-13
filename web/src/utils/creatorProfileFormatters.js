export function isBlockedInstagramCdnUrl(url) {
  const u = String(url || "");
  if (!u) return false;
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

export function formatIntOrDash(value) {
  const n = safeNumber(value);
  if (n === null) return "—";
  try {
    return Math.round(n).toLocaleString();
  } catch {
    return String(Math.round(n));
  }
}

export function formatPercentFromRatioOrDash(value) {
  const n = safeNumber(value);
  if (n === null) return "—";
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

export function formatDateTimeOrDash(v) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ja-JP");
}

export function buildProfileUrl(platform, username) {
  const u = String(username || "")
    .trim()
    .replace(/^@/, "");
  if (!u) return null;

  switch (String(platform || "").toLowerCase()) {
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

export function platformBadgeLabel(platform) {
  const p = String(platform || "").toLowerCase();
  if (p === "instagram") return "IG";
  if (p === "tiktok") return "TikTok";
  if (p === "youtube") return "YouTube";
  if (p === "x") return "X";
  return String(platform || "").toUpperCase();
}

export function statusLabel(status) {
  const s = String(status || "unreviewed").toLowerCase();
  if (s === "ok") return "OK";
  if (s === "ng") return "NG";
  if (s === "hold") return "保留";
  return "未判定";
}
