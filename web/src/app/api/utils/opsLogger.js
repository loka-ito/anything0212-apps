const MAX_STRING = 3000;
const MAX_DEPTH = 4;
const MAX_ARRAY_ITEMS = 30;

const SENSITIVE_KEYWORDS = [
  "secret",
  "token",
  "authorization",
  "password",
  "cookie",
  "jwt",
  "apikey",
  "api_key",
];

function isSensitiveKey(key) {
  if (!key) return false;
  const normalized = String(key).toLowerCase();
  return SENSITIVE_KEYWORDS.some((kw) => normalized.includes(kw));
}

function truncateString(value) {
  const s = String(value);
  if (s.length <= MAX_STRING) return s;
  return `${s.slice(0, MAX_STRING)}...(truncated)`;
}

function sanitizeValue(value, depth = 0, key = "", seen = new WeakSet()) {
  if (isSensitiveKey(key)) return "[REDACTED]";
  if (value == null) return value;

  const t = typeof value;
  if (t === "string") return truncateString(value);
  if (t === "number" || t === "boolean") return value;
  if (t === "bigint") return Number(value);
  if (t === "function") return "[Function]";
  if (value instanceof Date) return value.toISOString();

  if (value instanceof Error) {
    return {
      name: value.name || "Error",
      message: truncateString(value.message || ""),
      code: value.code ? String(value.code) : null,
    };
  }

  if (depth >= MAX_DEPTH) return "[MaxDepth]";

  if (Array.isArray(value)) {
    return value
      .slice(0, MAX_ARRAY_ITEMS)
      .map((item) => sanitizeValue(item, depth + 1, "", seen));
  }

  if (t === "object") {
    if (seen.has(value)) return "[Circular]";
    seen.add(value);
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = sanitizeValue(v, depth + 1, k, seen);
    }
    seen.delete(value);
    return out;
  }

  return truncateString(value);
}

function emit(level, event, fields = {}, error = null) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...sanitizeValue(fields),
  };

  if (error) {
    payload.error = sanitizeValue(error);
  }

  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
    return;
  }
  if (level === "warn") {
    console.warn(line);
    return;
  }
  console.info(line);
}

export function logInfo(event, fields = {}) {
  emit("info", event, fields);
}

export function logWarn(event, fields = {}) {
  emit("warn", event, fields);
}

export function logError(event, fields = {}, error = null) {
  emit("error", event, fields, error);
}
