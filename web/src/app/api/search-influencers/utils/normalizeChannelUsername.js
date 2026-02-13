// Shared normalization for YouTube (and other platforms if needed)
// - Keeps leading "@" if provided
// - Decodes URL-encoded handles like "@%E3%81%82..." into "@あ..."
// - Never throws

export function normalizeChannelUsername(v) {
  if (!v) return null;

  const raw = String(v).trim();
  if (!raw) return null;

  // If it starts with @, decode only the part after @
  if (raw.startsWith("@")) {
    const rest = raw.slice(1);
    if (!rest.includes("%")) return raw;

    try {
      return "@" + decodeURIComponent(rest);
    } catch {
      return raw;
    }
  }

  // Non-@ form: decode whole string if it looks encoded
  if (!raw.includes("%")) return raw;

  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
