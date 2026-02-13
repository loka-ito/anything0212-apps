export function normalizeBase(raw, { lower = true } = {}) {
  const s = String(raw || "")
    .trim()
    .replace(/^@/, "");
  return lower ? s.toLowerCase() : s;
}

export function isValidInstagramUsername(username) {
  const u = String(username || "")
    .trim()
    .toLowerCase();
  if (!u) return false;
  return /^[a-z0-9._]{1,30}$/.test(u);
}

export function isValidXUsername(username) {
  const u = String(username || "")
    .trim()
    .toLowerCase();
  if (!u) return false;
  return /^[a-z0-9_]{1,15}$/.test(u);
}

export function isValidTikTokUsername(username) {
  const u = String(username || "")
    .trim()
    .toLowerCase();
  if (!u) return false;
  // TikTok: fairly close to common rule (2-24, letters/numbers/._)
  return /^[a-z0-9._]{2,24}$/.test(u);
}

export function safeNonEmptyString(v) {
  const s = String(v || "").trim();
  return s ? s : null;
}

export function safePositiveNumber(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  if (n <= 0) return null;
  return n;
}

// Count-like numbers for creator metrics (followers/posts etc)
// - Accept numbers and common string formats ("1,234", "12.3K", "4.5M")
// - Returns null for empty/unparseable/<=0 (never overwrites existing with 0)
export function safeCountNumber(v) {
  if (v === null || v === undefined || v === "") return null;

  if (typeof v === "number") {
    return Number.isFinite(v) && v > 0 ? v : null;
  }

  const raw = String(v).trim();
  if (!raw) return null;

  // remove commas and spaces
  const s = raw.replace(/,/g, "").replace(/\s+/g, "");

  // e.g. "12.3K", "4.5M", "1.2B", or strings containing them ("1.2Msubscribers")
  const m = s.match(/(-?\d+(?:\.\d+)?)([KMB])?/i);
  if (!m) {
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  const base = Number(m[1]);
  if (!Number.isFinite(base)) return null;

  const suf = (m[2] || "").toUpperCase();
  const mult = suf === "K" ? 1e3 : suf === "M" ? 1e6 : suf === "B" ? 1e9 : 1;
  const n = base * mult;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parseInputsFromBody(body) {
  const inputs = Array.isArray(body?.inputs)
    ? body.inputs
    : typeof body?.username === "string" && body.username.trim()
      ? [body.username]
      : [];

  const cleaned = inputs.map((x) => String(x || "").trim()).filter(Boolean);

  // remove duplicates (case-insensitive)
  const seen = new Set();
  const unique = [];
  for (const v of cleaned) {
    const key = v.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(v);
  }
  return unique;
}
