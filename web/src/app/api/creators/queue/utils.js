export function now() {
  return new Date();
}

export function chunkArray(arr, chunkSize) {
  const out = [];
  const size = Math.max(1, Number(chunkSize) || 50);
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

export function clampString(s, max = 800) {
  const str = String(s || "");
  if (str.length <= max) return str;
  return str.slice(0, max);
}

export function isRetryableError(err) {
  const msg = String(err?.message || err || "").toLowerCase();

  // Apify 429 / rate limit
  if (msg.includes("429") || msg.includes("too many requests")) return true;

  // transient network-ish
  if (msg.includes("timeout") || msg.includes("econnreset")) return true;
  if (msg.includes("fetch failed") || msg.includes("network")) return true;

  return false;
}

export function computeNextAttemptDelaySeconds(attempt) {
  // attempt: 1,2,3...
  const base = 30;
  const exp = Math.pow(2, Math.max(0, attempt - 1));
  const raw = base * exp;
  const capped = Math.min(raw, 60 * 30); // max 30min
  const jitter = Math.floor(Math.random() * 10); // 0-9s
  return capped + jitter;
}
