export function safeJsonForLog(obj, maxLen = 2600) {
  try {
    const s = JSON.stringify(obj);
    if (s.length <= maxLen) return s;
    return s.slice(0, maxLen) + "...";
  } catch {
    return "[unserializable]";
  }
}

export function formatDbError(e) {
  if (!e || typeof e !== "object") {
    return { message: String(e || "Unknown error") };
  }
  return {
    message: e.message ? String(e.message) : String(e),
    code: e.code || null,
    constraint: e.constraint || null,
    detail: e.detail || null,
    table: e.table || null,
    column: e.column || null,
  };
}

export function extractSqlPreviewFromMessage(msg) {
  const s = String(msg || "");
  const m = s.match(/sqlPreview=\"([^\"]+)\"/);
  return m && m[1] ? m[1] : null;
}

export function extractParamsCountFromMessage(msg) {
  const s = String(msg || "");
  const m = s.match(/paramsCount=(\d+)/);
  if (!m || !m[1]) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}
