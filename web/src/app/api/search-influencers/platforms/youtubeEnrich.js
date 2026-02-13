import { runActorAndGetItems } from "../apify";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function safeNumber(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function formatDurationFromSeconds(seconds) {
  const s = safeNumber(seconds);
  if (s == null || s < 0) return "";
  const sec = Math.floor(s);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const ss = sec % 60;

  if (h > 0) {
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

function parseSubscriberTextToNumber(raw) {
  const s = String(raw || "")
    .replace(/\s+/g, "")
    .replace(/チャンネル登録者数/i, "")
    .replace(/登録者/i, "")
    .replace(/subscribers?/i, "")
    .trim();

  if (!s) return null;

  // 例: "1,234" "1234"
  if (/^[\d,]+$/.test(s)) {
    const n = Number(s.replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  }

  // 例: "1.23万人"
  const man = s.match(/^([0-9]+(?:\.[0-9]+)?)万人$/);
  if (man && man[1]) {
    const n = Number(man[1]);
    if (!Number.isFinite(n)) return null;
    return Math.round(n * 10000);
  }

  // 例: 12.3K / 1.2M
  const km = s.match(/^([0-9]+(?:\.[0-9]+)?)([KMB])$/i);
  if (km && km[1] && km[2]) {
    const n = Number(km[1]);
    if (!Number.isFinite(n)) return null;
    const unit = km[2].toUpperCase();
    const mul = unit === "K" ? 1e3 : unit === "M" ? 1e6 : 1e9;
    return Math.round(n * mul);
  }

  return null;
}

function extractBalancedJsonObject(source, startIndex) {
  // startIndex points to '{'
  let i = startIndex;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (; i < source.length; i++) {
    const ch = source[i];

    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === "{") {
      depth += 1;
      continue;
    }

    if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        const jsonText = source.slice(startIndex, i + 1);
        return jsonText;
      }
    }
  }

  return null;
}

function extractJsonByMarkers(html, markers) {
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx === -1) continue;

    const braceIdx = html.indexOf("{", idx + marker.length);
    if (braceIdx === -1) continue;

    const jsonText = extractBalancedJsonObject(html, braceIdx);
    if (!jsonText) continue;

    try {
      return JSON.parse(jsonText);
    } catch {
      // try next
    }
  }
  return null;
}

function extractHashtagsFromText(text) {
  const s = String(text || "");
  if (!s) return [];

  // #週プレ #福井梨莉華 等（日本語含む）
  const matches = s.match(/#[\p{L}\p{N}_]+/gu) || [];
  const cleaned = matches
    .map((t) => String(t).replace(/^#/, "").trim())
    .filter(Boolean);

  // unique
  return Array.from(new Set(cleaned));
}

function extractHashtagsFromInitialData(initialData) {
  try {
    const runs =
      initialData?.contents?.twoColumnWatchNextResults?.results?.results
        ?.contents?.[0]?.videoPrimaryInfoRenderer?.superTitleLink?.runs;

    if (!Array.isArray(runs)) return [];

    const tags = runs
      .map((r) => String(r?.text || ""))
      .filter((t) => t.trim().startsWith("#"))
      .map((t) => t.replace(/^#/, "").trim())
      .filter(Boolean);

    return Array.from(new Set(tags));
  } catch {
    return [];
  }
}

function extractSubscriberCountFromInitialData(initialData) {
  try {
    const txt =
      initialData?.contents?.twoColumnWatchNextResults?.results?.results
        ?.contents?.[1]?.videoSecondaryInfoRenderer?.owner?.videoOwnerRenderer
        ?.subscriberCountText?.simpleText ||
      initialData?.contents?.twoColumnWatchNextResults?.results?.results?.contents?.[1]?.videoSecondaryInfoRenderer?.owner?.videoOwnerRenderer?.subscriberCountText?.runs
        ?.map((r) => r?.text)
        .join("") ||
      "";

    const n = parseSubscriberTextToNumber(txt);
    return n;
  } catch {
    return null;
  }
}

export async function fetchYouTubeWatchMeta(videoId) {
  const id = String(videoId || "").trim();
  if (!id) return null;

  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;

  let html = "";
  try {
    const res = await fetch(url, {
      headers: {
        "user-agent": USER_AGENT,
        "accept-language": "ja,en-US;q=0.9,en;q=0.8",
      },
    });
    if (!res.ok) {
      throw new Error(
        `YouTube watch fetch failed: [${res.status}] ${res.statusText}`,
      );
    }
    html = await res.text();
  } catch (e) {
    console.error("fetchYouTubeWatchMeta: fetch failed", {
      videoId: id,
      error: e?.message || String(e),
    });
    return null;
  }

  const player = extractJsonByMarkers(html, [
    "var ytInitialPlayerResponse = ",
    "ytInitialPlayerResponse = ",
    '"ytInitialPlayerResponse":',
  ]);

  const initialData = extractJsonByMarkers(html, [
    "var ytInitialData = ",
    "ytInitialData = ",
    '"ytInitialData":',
  ]);

  const lengthSeconds =
    player?.videoDetails?.lengthSeconds ||
    player?.microformat?.playerMicroformatRenderer?.lengthSeconds ||
    null;

  const duration = formatDurationFromSeconds(lengthSeconds);
  const description =
    player?.videoDetails?.shortDescription ||
    player?.microformat?.playerMicroformatRenderer?.description?.simpleText ||
    "";

  const tagsFromInitial = extractHashtagsFromInitialData(initialData);
  const tagsFromDescription = extractHashtagsFromText(description);
  const hashtags = Array.from(
    new Set([...(tagsFromInitial || []), ...(tagsFromDescription || [])]),
  );

  const subscribers = extractSubscriberCountFromInitialData(initialData);

  return {
    duration,
    description,
    hashtags,
    numberOfSubscribers: subscribers,
  };
}

async function mapWithConcurrency(items, limit, mapper) {
  const out = new Array(items.length);
  let idx = 0;

  const workers = new Array(Math.min(limit, items.length))
    .fill(null)
    .map(async () => {
      while (idx < items.length) {
        const cur = idx++;
        out[cur] = await mapper(items[cur], cur);
      }
    });

  await Promise.all(workers);
  return out;
}

function chunkArray(arr, size) {
  const out = [];
  const n = Math.max(1, Number(size) || 50);
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

function normalizeYouTubeChannelId(raw) {
  const s = String(raw || "").trim();
  return s ? s : null;
}

// ✅ Always pass channel as URL to reduce actor input schema drift.
export function toYouTubeChannelUrlFromId(channelId) {
  const id = normalizeYouTubeChannelId(channelId);
  if (!id) return null;
  return `https://www.youtube.com/channel/${encodeURIComponent(id)}`;
}

// ✅ NEW: 2nd-stage enrich
// - Run streamers/youtube-channel-scraper with maxResults=1 to fetch aboutChannelInfo
// - Returns Map(channelId -> aboutChannelInfo)
export async function fetchYouTubeAboutChannelInfoMap(
  channelIds,
  apiToken,
  opts = {},
) {
  const uniq = Array.from(
    new Set(
      (Array.isArray(channelIds) ? channelIds : [])
        .map(normalizeYouTubeChannelId)
        .filter(Boolean),
    ),
  );

  const map = new Map();
  if (!uniq.length) return map;

  const actorId = "streamers~youtube-channel-scraper";
  const chunkSize = Math.max(1, Math.min(Number(opts.chunkSize || 30), 100));

  const chunks = chunkArray(uniq, chunkSize);

  for (const chunk of chunks) {
    const startUrls = chunk
      .map((id) => toYouTubeChannelUrlFromId(id))
      .filter(Boolean)
      .map((url) => ({ url, method: "GET" }));

    if (!startUrls.length) continue;

    const input = {
      startUrls,
      // NOTE: user confirmed maxResults=0 is not workable in their setup.
      maxResults: 1,
      maxResultsShorts: 0,
      maxResultStreams: 0,
      sortVideosBy: "NEWEST",
    };

    let items = [];
    try {
      items = await runActorAndGetItems(actorId, input, apiToken);
    } catch (e) {
      console.error("fetchYouTubeAboutChannelInfoMap: actor run failed", {
        actorId,
        message: e?.message || String(e),
      });
      continue;
    }

    for (const it of items || []) {
      const about = it?.aboutChannelInfo;
      if (!about || typeof about !== "object") continue;

      const id = normalizeYouTubeChannelId(
        about.channelId || it.channelId || it.ChannelId || it.ownerId,
      );
      if (!id) continue;

      // Do not overwrite if already set (same channel might appear multiple times)
      if (!map.has(id)) {
        map.set(id, about);
      }
    }
  }

  return map;
}

export async function enrichYouTubeDatasetItems(items, opts = {}) {
  const concurrency = Math.max(1, Math.min(Number(opts.concurrency || 4), 8));
  const throttleMs = Math.max(0, Math.min(Number(opts.throttleMs || 0), 500));

  if (!Array.isArray(items) || items.length === 0) return items;

  const enriched = await mapWithConcurrency(items, concurrency, async (it) => {
    const copy = it && typeof it === "object" ? { ...it } : it;
    const videoId = copy?.id || copy?.VideoId || copy?.videoId || "";
    if (!videoId) return copy;

    const need =
      !copy?.duration &&
      !copy?.lengthText &&
      !copy?.description &&
      !copy?.text &&
      !copy?.numberOfSubscribers &&
      !copy?.subscribers;

    if (!need) return copy;

    const meta = await fetchYouTubeWatchMeta(videoId);
    if (!meta) return copy;

    // attach fields in the shapes our processYouTubeResults already understands
    if (meta.duration && !copy.duration) copy.duration = meta.duration;
    if (meta.description && !copy.description)
      copy.description = meta.description;
    if (
      Array.isArray(meta.hashtags) &&
      meta.hashtags.length &&
      !copy.hashtags
    ) {
      copy.hashtags = meta.hashtags;
    }
    if (meta.numberOfSubscribers != null && !copy.numberOfSubscribers) {
      copy.numberOfSubscribers = meta.numberOfSubscribers;
    }

    if (throttleMs) {
      await sleep(throttleMs);
    }

    return copy;
  });

  return enriched;
}
