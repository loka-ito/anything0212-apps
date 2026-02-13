import { normalizeChannelUsername } from "../utils/normalizeChannelUsername";

function extractHandleFromChannelUrl(rawUrl) {
  const url = String(rawUrl || "").trim();
  if (!url) return "";

  // Expect forms like https://www.youtube.com/@handle
  const m = url.match(/youtube\.com\/(@[^/?#]+)/i);
  if (!m || !m[1]) return "";
  try {
    return decodeURIComponent(String(m[1]).trim());
  } catch {
    return String(m[1]).trim();
  }
}

function normalizeChannelIdKey(raw) {
  const s = String(raw || "").trim();
  return s ? s : null;
}

function pickNonEmptyString(...candidates) {
  for (const c of candidates) {
    if (typeof c !== "string") continue;
    const t = c.trim();
    if (t) return t;
  }
  return null;
}

function pickBiographyFromAbout(about) {
  if (!about || typeof about !== "object") return null;
  return pickNonEmptyString(
    about.description,
    about.about,
    about.channelDescription,
    about.aboutDescription,
    about.aboutText,
    about?.descriptionText,
  );
}

function pickIconFromAbout(about) {
  if (!about || typeof about !== "object") return null;
  return pickNonEmptyString(
    about.channelAvatarUrl,
    about.channelAvatar,
    about.avatarUrl,
    about.avatar,
    about.channelThumbnailUrl,
    about.thumbnailUrl,
    about.channelImageUrl,
    about.imageUrl,
    about.profileImageUrl,
  );
}

export function buildYouTubeCreators(items, opts = {}) {
  const aboutMap = opts?.aboutMap instanceof Map ? opts.aboutMap : null;

  const byChannel = new Map();
  for (const it of items || []) {
    const videoId = it.id || it.VideoId || it.videoId || "";

    // ✅ MUST: key is always channelId (= platformUserId)
    // If channelId is missing, skip (never create platform_user_id = NULL creators)
    const channelIdRaw = it?.channelId ? String(it.channelId).trim() : "";
    if (!channelIdRaw) {
      continue;
    }
    const platformUserId = channelIdRaw;
    const key = channelIdRaw.toLowerCase();

    const channelName = it.channelName || it.channel || "";
    const channelUrlRaw =
      it.channelUrl || it.channelURL || it.channelLink || "";

    // username priority: channelHandle -> channelUrl(@xxx) -> channelName -> channelId
    const channelHandleRaw = it.channelHandle || it.channelUsername || "";
    const normalizedHandleWithAtA = normalizeChannelUsername(channelHandleRaw);
    const handleNoAtA = normalizedHandleWithAtA
      ? String(normalizedHandleWithAtA).replace(/^@/, "")
      : "";

    const urlHandleRaw = extractHandleFromChannelUrl(channelUrlRaw);
    const normalizedHandleWithAtB = normalizeChannelUsername(urlHandleRaw);
    const handleNoAtB = normalizedHandleWithAtB
      ? String(normalizedHandleWithAtB).replace(/^@/, "")
      : "";

    const username = String(
      handleNoAtA || handleNoAtB || channelName || channelIdRaw || "",
    );
    if (!username) continue;

    const likes = Number(it.likeCount || 0) || 0;
    const comments = Number(it.commentCount || 0) || 0;
    const published = it.publishDate || it.date || null;
    const thumb = videoId
      ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
      : null;

    // ✅ Apify: numberOfSubscribers
    // Stop-bleeding: "取れない=0" を入れると upsert の COALESCE で既存値を潰すので、取れない時は null に寄せる
    const subsRaw =
      it?.numberOfSubscribers != null
        ? it.numberOfSubscribers
        : it?.subscribers != null
          ? it.subscribers
          : null;
    const subsNum = Number(subsRaw);
    const subs = Number.isFinite(subsNum) && subsNum > 0 ? subsNum : null;

    // ✅ Stage2: aboutMap (channelId -> aboutChannelInfo)
    const aboutKey = normalizeChannelIdKey(channelIdRaw);
    const about = aboutMap && aboutKey ? aboutMap.get(aboutKey) : null;
    const aboutBio = pickBiographyFromAbout(about);
    const aboutIcon = pickIconFromAbout(about);

    if (!byChannel.has(key)) {
      // Always generate channel URL from normalized handle when possible.
      // (display uses decoded handle; URL uses encodeURIComponent)
      let externalUrl = "";
      if (handleNoAtA) {
        externalUrl = `https://www.youtube.com/@${encodeURIComponent(handleNoAtA)}`;
      } else if (handleNoAtB) {
        externalUrl = `https://www.youtube.com/@${encodeURIComponent(handleNoAtB)}`;
      } else {
        externalUrl = `https://www.youtube.com/channel/${encodeURIComponent(String(channelIdRaw))}`;
      }

      const iconStage1 =
        it.channelThumbnailUrl || it.channelIcon || it.authorThumbnail || null;

      byChannel.set(key, {
        username,
        fullName: channelName || username,
        // Stop-bleeding: Stage1 は取れない項目を空文字/0で入れない（upsert の COALESCE で既存が壊れる）
        biography: aboutBio || null,
        followersCount: null,
        followsCount: null,
        postsCount: null,
        profilePicUrlHD: aboutIcon || iconStage1,
        profilePicUrl: aboutIcon || iconStage1,
        iconUrl: aboutIcon || iconStage1,
        externalUrl,
        platformUserId,
        latestPosts: [],
        _latestTs: null,
        _likes: 0,
        _comments: 0,
        _count: 0,
      });
    }
    const entry = byChannel.get(key);

    // ✅ Stage2: fill missing biography/icon if available (do not overwrite existing non-empty)
    if (!entry.biography && aboutBio) {
      entry.biography = aboutBio;
    }
    if (!entry.iconUrl && aboutIcon) {
      entry.iconUrl = aboutIcon;
    }
    if (!entry.profilePicUrlHD && aboutIcon) {
      entry.profilePicUrlHD = aboutIcon;
    }
    if (!entry.profilePicUrl && aboutIcon) {
      entry.profilePicUrl = aboutIcon;
    }

    // 保存中に subs が取れている場合は最新値で上書き（0 や NaN は入れない）
    if (subs != null) {
      entry.followersCount = subs;
    }

    // platformUserId is always channelId for YouTube; never overwrite.

    // Stop-bleeding: 初期値 null でも加算できるようにする
    entry.postsCount = (entry.postsCount ?? 0) + 1;
    entry._likes = (entry._likes ?? 0) + likes;
    entry._comments = (entry._comments ?? 0) + comments;
    entry._count = (entry._count ?? 0) + 1;

    const ts = published ? new Date(published).getTime() : -1;
    const cur = entry._latestTs ? new Date(entry._latestTs).getTime() : -1;
    if (ts > cur) entry._latestTs = published;
    if (entry.latestPosts.length < 5) {
      entry.latestPosts.push({
        displayUrl: thumb,
        likesCount: likes,
        commentsCount: comments,
        timestamp: published,
      });
    }
  }

  const creators = Array.from(byChannel.values()).map((v) => ({
    username: v.username,
    fullName: v.fullName,
    biography: v.biography,
    followersCount: v.followersCount,
    followsCount: v.followsCount,
    postsCount: v.postsCount,
    profilePicUrlHD: v.profilePicUrlHD,
    profilePicUrl: v.profilePicUrl,
    iconUrl: v.iconUrl,
    externalUrl: v.externalUrl,
    platformUserId: v.platformUserId,
    latestPosts: v.latestPosts,
  }));

  return creators;
}
