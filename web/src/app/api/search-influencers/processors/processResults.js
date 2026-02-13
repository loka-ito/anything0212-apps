import { normalizeChannelUsername } from "../utils/normalizeChannelUsername";

function extractHandleFromChannelUrl(rawUrl) {
  const url = String(rawUrl || "").trim();
  if (!url) return "";

  const m = url.match(/youtube\.com\/(@[^/?#]+)/i);
  if (!m || !m[1]) return "";

  try {
    return decodeURIComponent(String(m[1]).trim());
  } catch {
    return String(m[1]).trim();
  }
}

export function processResults(items, type, platform = "instagram", ctx = {}) {
  // Debug: Log first item to see available fields
  if (items && items.length > 0) {
    console.log("First item sample:", JSON.stringify(items[0], null, 2));
    console.log("All available field names:", Object.keys(items[0]));
  }

  if (platform === "tiktok") {
    return processTikTokResults(items, ctx);
  }

  if (platform === "youtube") {
    return processYouTubeResults(items, ctx);
  }

  if (platform === "x") {
    return processXResults(items, ctx);
  }

  // Instagram default mapping
  return processInstagramResults(items);
}

function processTikTokResults(items, ctx = {}) {
  const inputValue = ctx?.inputValue || "";
  return items.map((item, index) => {
    const author = item.authorMeta || item.author || item.user || {};
    const video = item.videoMeta || item.video || {};

    // normalize basics
    const id = item.id || `tt-post-${index}`;
    const videoMetaCoverUrl =
      video.coverUrl ||
      item.cover ||
      video.cover ||
      item.videoThumbnail ||
      null;
    const webVideoUrl =
      item.webVideoUrl ||
      item.shareUrl ||
      item.url ||
      ((author.name || author.uniqueId) && id
        ? `https://www.tiktok.com/@${
            author.name || author.uniqueId
          }/video/${id}`
        : "");
    const createTime =
      item.createTimeISO || item.createTime || item.timestamp || null;
    const text = item.text || item.desc || "";

    const playCount = Number(item.playCount || item.stats?.playCount || 0) || 0;
    const diggCount =
      Number(item.diggCount || item.likesCount || item.stats?.diggCount || 0) ||
      0;
    const commentCount =
      Number(item.commentCount || item.stats?.commentCount || 0) || 0;
    const shareCount =
      Number(item.shareCount || item.stats?.shareCount || 0) || 0;
    const collectCount =
      Number(item.collectCount || item.stats?.collectCount || 0) || 0;
    const isSlideshow = Boolean(item.isSlideshow);
    const isSponsored = Boolean(item.isAd || item.isSponsored);

    const hashtags = Array.isArray(item.hashtags)
      ? item.hashtags
          .map((h) =>
            typeof h === "string" ? h : h?.name || h?.title || h?.tag || "",
          )
          .filter(Boolean)
      : [];
    const mentionNames = Array.isArray(item.detailedMentions)
      ? item.detailedMentions.map((m) => m?.name).filter(Boolean)
      : [];
    const textLanguage = item.textLanguage || item.language || item.lang || "";

    const fans =
      Number(
        author.fans ||
          author.followerCount ||
          author.fansCount ||
          item.stats?.followerCount ||
          0,
      ) || 0;
    const following =
      Number(
        author.following || author.followingCount || author.followCount || 0,
      ) || 0;
    const authorVideo =
      Number(
        author.video || author.videoCount || author.stats?.videoCount || 0,
      ) || 0;
    const authorHeart = Number(author.heart || author.heartCount || 0) || 0;

    const ffRatio = fans > 0 ? (following / fans) * 100 : null;
    const authorAvgHeart = authorVideo > 0 ? authorHeart / authorVideo : 0;

    const authorAvatar =
      author.avatar ||
      author.avatarThumb ||
      author.avatarMedium ||
      author.avatarLarger ||
      null;

    // Build requested columns + keep legacy fields for compatibility
    return {
      // requested columns
      id,
      videoMetaCoverUrl,
      webVideoUrl,
      createTime,
      text,
      playCount,
      diggCount,
      commentCount,
      shareCount,
      collectCount,
      isSlideshow,
      isSponsored,
      mentionNames,
      hashtags,
      textLanguage,
      input: item.input || inputValue || "",
      authorId: author.id || "",
      authorAvatar,
      authorProfileUrl:
        author.profileUrl ||
        (author.name || author.uniqueId
          ? `https://www.tiktok.com/@${author.name || author.uniqueId}`
          : ""),
      authorName: author.name || author.uniqueId || author.username || "",
      authorNickName: author.nickName || author.nickname || author.name || "",
      authorSignature:
        author.signature || author.bio || author.description || "",
      authorBioLink: author.bioLink || author.website || "",
      authorCommerceUser: Boolean(author.commerceUserInfo?.commerceUser),
      authorTtSeller: Boolean(author.ttSeller),
      authorVerified: Boolean(author.verified || author.isVerified),
      authorFans: fans,
      authorFollowing: following,
      ffRatio,
      authorFriends: Number(author.friends || author.friendCount || 0) || 0,
      authorVideo,
      authorHeart,
      authorAvgHeart,
      authorRoomId: author.roomId || "",

      // legacy keys used by current UI
      postId: id,
      postUrl: webVideoUrl,
      postCaption: text,
      postDate: createTime,
      likesCount: diggCount,
      commentsCount: commentCount,
      thumbnailUrl: videoMetaCoverUrl,
      displayUrl: videoMetaCoverUrl,
      profileImageUrl: authorAvatar,
      ownerUsername: author.name || author.uniqueId || author.username || "",
      ownerFullName: author.nickName || author.nickname || "",
      hashtagsArray: hashtags,
      musicName: item.musicMeta?.musicName || item.music?.title || "",
      sourcePlatform: "tiktok",
    };
  });
}

function processYouTubeResults(items, ctx = {}) {
  const inputValue = ctx?.inputValue || "";
  return items.map((item, index) => {
    const videoId = item.id || item.VideoId || item.videoId || `yt-${index}`;
    const url =
      item.url ||
      item.PageURL ||
      (videoId ? `https://www.youtube.com/watch?v=${videoId}` : "");

    // Apify expected keys
    const title = item.title || item.videoTitle || "";
    const published = item.publishDate || item.date || null;

    const channelHandleRaw = item.channelHandle || item.channelUsername || "";
    const normalizedHandleWithAtA = normalizeChannelUsername(channelHandleRaw);
    const handleNoAtA = normalizedHandleWithAtA
      ? String(normalizedHandleWithAtA).replace(/^@/, "")
      : "";

    const channelUrlRaw =
      item.channelUrl || item.channelURL || item.channelLink || "";
    const urlHandleRaw = extractHandleFromChannelUrl(channelUrlRaw);
    const normalizedHandleWithAtB = normalizeChannelUsername(urlHandleRaw);
    const handleNoAtB = normalizedHandleWithAtB
      ? String(normalizedHandleWithAtB).replace(/^@/, "")
      : "";

    const channelName = item.channelName || item.channel || "";
    const channelId = item.channelId || item.ChannelId || "";

    // IMPORTANT: keep the same fallback order as buildYouTubeCreators
    // so run_posts.owner_username can resolve to the same creator_id.
    const channelUsername = String(
      handleNoAtA || handleNoAtB || channelName || channelId || "",
    ).trim();

    // Always generate channel URL from normalized handle when possible.
    // (display uses decoded handle; URL uses encodeURIComponent)
    const channelUrl = handleNoAtA
      ? `https://www.youtube.com/@${encodeURIComponent(handleNoAtA)}`
      : handleNoAtB
        ? `https://www.youtube.com/@${encodeURIComponent(handleNoAtB)}`
        : channelUrlRaw ||
          (channelId
            ? `https://www.youtube.com/channel/${encodeURIComponent(
                String(channelId),
              )}`
            : "");

    const likes = Number(item.likeCount || item.likes || 0) || 0;
    const comments = Number(item.commentCount || item.commentsCount || 0) || 0;
    const viewCount = Number(item.viewCount || item.views || 0) || 0;

    // ✅ Apify: duration / hashtags / text / numberOfSubscribers
    const duration = item.duration || item.lengthText || ""; // e.g. 00:13:26
    const hashtags = Array.isArray(item.hashtags)
      ? item.hashtags
          .map((h) => (typeof h === "string" ? h : h?.name || h?.text || ""))
          .filter(Boolean)
      : [];
    const text = item.text || item.description || item.desc || "";
    const numberOfSubscribers =
      Number(item.numberOfSubscribers || item.subscribers || 0) || 0;

    const channelThumbnailUrl =
      item.channelThumbnailUrl ||
      item.channelIcon ||
      item.authorThumbnail ||
      null;

    const thumb = videoId
      ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
      : null;

    return {
      // UI requested fields (normalized)
      id: videoId,
      url,
      title,
      date: published,
      thumbnailUrl: thumb,
      duration,
      hashtags,
      text,
      viewCount,
      likes,
      commentsCount: comments,
      numberOfSubscribers,
      input: item.input || inputValue || "",
      channelName,
      channelUrl,
      channelUsername,
      channelId,
      channelThumbnailUrl,

      // legacy + compatibility for current ingest/UI
      postId: videoId,
      postType: "video",
      postUrl: url,
      displayUrl: thumb,
      postCaption: title,
      postText: text,
      postDate: published,
      hashtagsArray: hashtags,
      hashtagsString: Array.isArray(hashtags) ? hashtags.join(" | ") : "",
      likesCount: likes,
      playCount: viewCount,
      postFormat: "video",
      isSponsored: false,
      taggedAccounts: "",
      locationName: "",
      ownerFullName: channelName,
      ownerUsername: channelUsername,
      ownerId: channelId,
      profileImageUrl: channelThumbnailUrl,
      sourcePlatform: "youtube",
    };
  });
}

function processInstagramResults(items) {
  const hashString = (str) => {
    // simple stable hash (djb2) -> base36
    const s = String(str || "");
    let h = 5381;
    for (let i = 0; i < s.length; i++) {
      h = (h * 33) ^ s.charCodeAt(i);
    }
    return (h >>> 0).toString(36);
  };

  const extractShortcodeFromUrl = (url) => {
    const u = String(url || "");
    // instagram post URL: /p/<code>/, /reel/<code>/, /tv/<code>/
    const m = /instagram\.com\/(?:p|reel|tv)\/([^\/\?]+)\//i.exec(u);
    if (m && m[1]) return m[1];
    return null;
  };

  const normalizeDate = (raw) => {
    if (raw == null || raw === "") {
      return null;
    }

    // numeric timestamp (seconds or ms)
    if (typeof raw === "number" && Number.isFinite(raw)) {
      const ms = raw < 1e12 ? raw * 1000 : raw;
      const d = new Date(ms);
      if (Number.isNaN(d.getTime())) return null;
      return d.toISOString();
    }

    const s = String(raw).trim();
    if (!s) return null;

    // numeric string
    if (/^\d+$/.test(s)) {
      const n = Number(s);
      if (!Number.isFinite(n)) return null;
      const ms = n < 1e12 ? n * 1000 : n;
      const d = new Date(ms);
      if (Number.isNaN(d.getTime())) return null;
      return d.toISOString();
    }

    // ISO-like
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString();
  };

  return items.map((item, index) => {
    // Try multiple field names for profile image
    const profileImageUrl =
      item.profile_pic_url ||
      item.ownerProfilePicUrl ||
      item.profilePicUrl ||
      item.ownerProfilePictureUrl ||
      item.profilePictureUrl ||
      item.owner?.profilePicUrl ||
      item.owner?.profile_pic_url ||
      null;

    // tagged-scraper などで field 名が揺れるので広めに拾う
    const shortCode =
      item.shortCode ||
      item.shortcode ||
      item.code ||
      item.short_code ||
      item.mediaShortcode ||
      null;

    const urlCandidate =
      item.url || item.postUrl || item.link || item.permalink || "";
    const parsedFromUrl = extractShortcodeFromUrl(urlCandidate);

    const stableFallbackId = `ig_${hashString(
      parsedFromUrl ||
        shortCode ||
        item.id ||
        urlCandidate ||
        JSON.stringify(item),
    )}`;

    const postId = item.id || shortCode || parsedFromUrl || stableFallbackId;
    const postUrl =
      urlCandidate ||
      (shortCode || parsedFromUrl
        ? `https://www.instagram.com/p/${shortCode || parsedFromUrl}/`
        : "");

    const postDate = normalizeDate(
      item.timestamp ||
        item.takenAtTimestamp ||
        item.taken_at ||
        item.takenAt ||
        item.createdAt ||
        null,
    );

    const hashtagsArr = Array.isArray(item.hashtags)
      ? item.hashtags
          .map((h) => String(typeof h === "string" ? h : h?.name || ""))
          .filter(Boolean)
      : [];

    const mentionsArr = Array.isArray(item.mentions)
      ? item.mentions
          .map((m) => String(typeof m === "string" ? m : m?.username || ""))
          .filter(Boolean)
      : [];

    return {
      // ①投稿ID（postId は platform+post_id のユニークキーになるので、絶対に安定させる）
      postId,
      // ②投稿タイプ
      postType: item.type || item.productType || "feed",
      // ③投稿URL
      postUrl,
      // 追加: 生のdisplayUrl（関連投稿サムネイル算出用）
      displayUrl: item.displayUrl || item.display_url || null,
      // ④投稿本文
      postCaption: item.caption || item.text || "",
      // ⑤投稿日時（※空文字は入れない。無ければ null）
      postDate,
      // ⑥ハッシュタグ
      hashtags: hashtagsArr.length ? hashtagsArr.join(", ") : "",
      hashtagsArray: hashtagsArr,
      // ⑦メンションしたアカウント
      mentions: mentionsArr.length ? mentionsArr.join(", ") : "",
      // ⑧いいね数
      likesCount: item.likesCount || item.likes || item.likeCount || 0,
      // ⑨コメント数
      commentsCount:
        item.commentsCount || item.comments || item.commentCount || 0,
      // ⑩投稿フォーマット
      postFormat: item.displayUrl
        ? item.videoUrl
          ? "video"
          : "image"
        : "carousel",
      // ⑪広告・タイアップ投稿か
      isSponsored: item.isSponsored || item.isPaidPartnership || false,
      // ⑫タグ付けしたアカウント
      taggedAccounts: item.taggedUsers
        ? item.taggedUsers.map((u) => u.username || u).join(", ")
        : "",
      // ⑬位置情報名
      locationName: item.locationName || "",
      // ⑭投稿者名
      ownerFullName: item.ownerFullName || item.ownerName || "",
      // ⑮投稿者ユーザー名
      ownerUsername: item.ownerUsername || item.owner?.username || "",
      // ⑯投稿者ID
      ownerId: item.ownerId || item.owner?.id || "",
      // サムネイルURL（ホスティング前の元URL）
      thumbnailUrl:
        item.thumbnailUrl ||
        item.thumbnail_url ||
        item.displayUrl ||
        item.display_url ||
        (Array.isArray(item.imageUrls) && item.imageUrls.length > 0
          ? item.imageUrls[0]
          : Array.isArray(item.images) && item.images.length > 0
            ? item.images[0]
            : item.videoThumbnailUrl || null),
      // プロフィール画像URL（ホスティング前の元URL）
      profileImageUrl,
      sourcePlatform: "instagram",
    };
  });
}

function processXResults(items, ctx = {}) {
  const inputValue = ctx?.inputValue || "";
  return (items || []).map((item, index) => {
    // Apify tweet-scraper (X) は actor/version により key が揺れるので広めに拾う
    const author = item.author || item.user || {};

    const url =
      item.Url ||
      item.URL ||
      item.url ||
      item.tweetUrl ||
      item.link ||
      item.permalink ||
      "";

    const id =
      item.id ||
      item.tweetId ||
      item.id_str ||
      (url ? String(url).split("/").filter(Boolean).pop() : null) ||
      `x-${index}`;

    const text = item.text || item.fullText || item.full_text || "";
    const createTime =
      item.createdAt || item.created_at || item.created || null;

    const viewCount =
      Number(item.viewCount || item.view_count || item.views || 0) || 0;
    const likeCount =
      Number(item.likeCount || item.favorite_count || item.likes || 0) || 0;
    const replyCount =
      Number(item.replyCount || item.reply_count || item.replies || 0) || 0;
    const retweetCount =
      Number(item.retweetCount || item.retweet_count || item.retweets || 0) ||
      0;
    const quoteCount = Number(item.quoteCount || item.quote_count || 0) || 0;
    const bookmarkCount =
      Number(item.bookmarkCount || item.bookmark_count || 0) || 0;

    // hashtags: entities.hashtags[].text
    const entitiesHashtags = item.entities?.hashtags;
    const hashtags = Array.isArray(entitiesHashtags)
      ? entitiesHashtags
          .map((h) => (typeof h === "string" ? h : h?.text || h?.name || ""))
          .filter(Boolean)
      : Array.isArray(item.hashtags)
        ? item.hashtags
            .map((h) => (typeof h === "string" ? h : h?.text || h?.name || ""))
            .filter(Boolean)
        : [];

    const entitiesMentions =
      item.entities?.user_mentions || item.entities?.mentions;
    const mentionNames = Array.isArray(entitiesMentions)
      ? entitiesMentions
          .map((m) => m?.screen_name || m?.username || m?.name || "")
          .filter(Boolean)
      : Array.isArray(item.user_mentions)
        ? item.user_mentions
            .map((m) => m?.screen_name || m?.username || m?.name || "")
            .filter(Boolean)
        : [];

    const externalUrlsArr = item.entities?.urls;
    const externalUrls = Array.isArray(externalUrlsArr)
      ? externalUrlsArr
          .map((u) => u?.expanded_url || u?.expandedUrl || u?.url || "")
          .filter(Boolean)
      : [];

    const textLanguage = item.lang || "";

    // media[0] を参照（画像/動画のサムネイル）
    const media0 = Array.isArray(item.media)
      ? item.media[0]
      : Array.isArray(item.medias)
        ? item.medias[0]
        : null;

    const coverUrl =
      (typeof media0 === "string" ? media0 : null) ||
      media0?.mediaUrl ||
      media0?.media_url ||
      media0?.url ||
      media0?.thumbnailUrl ||
      media0?.thumbnail_url ||
      media0?.preview_image_url ||
      media0?.media_url_https ||
      null;

    // 投稿者プロフィール画像（author.profilePicture）
    const authorAvatar =
      author.profilePicture ||
      author.profile_picture ||
      author.profile_image_url_https ||
      author.profile_image_url ||
      null;

    // 投稿者のハンドル（@無し）
    let handle =
      author.username ||
      author.screenName ||
      author.screen_name ||
      author.handle ||
      "";
    if (!handle && url) {
      const m = /https?:\/\/(?:twitter\.com|x\.com)\/([^\/]+)\//i.exec(
        String(url),
      );
      if (m && m[1]) handle = m[1];
    }

    const profileUrl =
      author.profileUrl ||
      author.profile_url ||
      (handle ? `https://x.com/${String(handle).replace(/^@/, "")}` : "");

    const followers =
      Number(
        author.followersCount ||
          author.followers_count ||
          author.followers ||
          author.followerCount ||
          0,
      ) || 0;
    const following =
      Number(
        author.followingCount ||
          author.followsCount ||
          author.friends_count ||
          author.following ||
          0,
      ) || 0;
    const ffRatio = followers > 0 ? (following / followers) * 100 : null;

    return {
      // normalized keys for X tables
      id,
      videoMetaCoverUrl: coverUrl,
      webVideoUrl: url,
      createTime,
      text,
      playCount: viewCount, // impressions
      diggCount: likeCount,
      commentCount: replyCount,
      shareCount: retweetCount,
      quoteCount,
      collectCount: bookmarkCount,
      isSlideshow: false,
      isSponsored: false,
      mentionNames,
      hashtags,
      externalUrls,
      textLanguage,
      input: inputValue || "",

      authorId: author.id || author.id_str || "",
      authorAvatar,
      authorProfileUrl: profileUrl,
      authorName: String(handle || "").replace(/^@/, ""),
      authorNickName: author.name || author.displayName || "",
      authorSignature: author.description || author.bio || "",
      authorBioLink: author.website || author.url || "",
      authorCommerceUser: false,
      authorTtSeller: false,
      authorVerified: Boolean(author.verified || author.isVerified),
      authorFans: followers,
      authorFollowing: following,
      ffRatio,
      authorFriends: 0,
      authorVideo: 0,
      authorHeart: 0,
      authorAvgHeart: 0,
      authorRoomId: "",

      // legacy keys for compatibility (DB保存/既存UI)
      postId: id,
      postUrl: url,
      postCaption: text,
      postDate: createTime,
      likesCount: likeCount,
      commentsCount: replyCount,
      thumbnailUrl: coverUrl,
      displayUrl: coverUrl,
      profileImageUrl: authorAvatar,
      ownerUsername: String(handle || "").replace(/^@/, ""),
      ownerFullName: author.name || author.displayName || "",
      hashtagsArray: hashtags,
      // ✅ X専用: upsertRunPosts 側で保存する
      retweetCount,
      lang: textLanguage,
      sourcePlatform: "x",
    };
  });
}
