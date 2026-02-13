export function validateCreateRequest(body) {
  const { type, query, results, platform } = body || {};

  if (!type || !query || !Array.isArray(results) || !platform) {
    return { valid: false, error: "platform, type, query, results は必須です" };
  }

  return { valid: true };
}

export function parseLimit(searchParams) {
  const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10), 200);
  return limit;
}
