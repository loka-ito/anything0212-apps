// ✅ Instagram username validation (ASCII only)
// - Prevent infinite retry loops for invalid usernames like "kōki" (combining chars)
// - Instagram allowed: a-z, 0-9, period, underscore (max 30 chars)
export function isValidInstagramUsername(username) {
  const u = String(username || "")
    .trim()
    .toLowerCase();
  if (!u) return false;
  return /^[a-z0-9._]{1,30}$/.test(u);
}

export function normalizeUsername(raw) {
  return String(raw || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
}
