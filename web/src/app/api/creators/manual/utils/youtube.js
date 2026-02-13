export function parseYouTubeInput(raw) {
  const s = String(raw || "").trim();
  if (!s) {
    return { ok: false, code: "INVALID_INPUT", message: "入力が空です" };
  }

  // URL forms
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);

      // /@handle
      const mHandle = u.pathname.match(/^\/(@[^\/]+)(?:\/|$)/i);
      if (mHandle && mHandle[1]) {
        const at = decodeURIComponent(mHandle[1]);
        const handleNoAt = String(at).replace(/^@/, "");
        const startUrl = `https://www.youtube.com/@${encodeURIComponent(handleNoAt)}`;
        return {
          ok: true,
          startUrl,
          searchQuery: `youtube:@${handleNoAt}`,
        };
      }

      // /channel/UCxxxx
      const mChannel = u.pathname.match(/^\/channel\/([^\/]+)(?:\/|$)/i);
      if (mChannel && mChannel[1]) {
        const channelId = decodeURIComponent(mChannel[1]);
        const startUrl = `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`;
        return {
          ok: true,
          startUrl,
          searchQuery: `youtube:${channelId}`,
        };
      }

      // /c/xxxx or /user/xxxx -> pass as-is (actor側で解決できる可能性)
      const startUrl = u.toString();
      return {
        ok: true,
        startUrl,
        searchQuery: `youtube:${startUrl}`,
      };
    } catch {
      return {
        ok: false,
        code: "INVALID_INPUT",
        message: "YouTube URL の形式が不正です",
      };
    }
  }

  // @handle
  if (s.startsWith("@")) {
    const handleNoAt = s.replace(/^@/, "");
    if (!handleNoAt) {
      return {
        ok: false,
        code: "INVALID_INPUT",
        message: "YouTube handle が不正です",
      };
    }
    const startUrl = `https://www.youtube.com/@${encodeURIComponent(handleNoAt)}`;
    return { ok: true, startUrl, searchQuery: `youtube:@${handleNoAt}` };
  }

  // channelId direct
  if (/^UC[0-9A-Za-z_-]{10,}$/.test(s)) {
    const startUrl = `https://www.youtube.com/channel/${encodeURIComponent(s)}`;
    return { ok: true, startUrl, searchQuery: `youtube:${s}` };
  }

  // handle without '@' (UX)
  if (/^[0-9A-Za-z._-]{2,50}$/.test(s)) {
    const startUrl = `https://www.youtube.com/@${encodeURIComponent(s)}`;
    return { ok: true, startUrl, searchQuery: `youtube:@${s}` };
  }

  return {
    ok: false,
    code: "INVALID_INPUT",
    message: "YouTube の入力が不正です",
  };
}
