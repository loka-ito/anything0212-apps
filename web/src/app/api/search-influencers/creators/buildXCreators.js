export function buildXCreators(items, ctx = {}) {
  // Allow passing either a ctx object ({ inputValue }) or a raw string
  const inputValue =
    typeof ctx === "string" ? ctx : ctx?.inputValue || ctx?.query || "";

  // Group tweets by author username
  const byUser = new Map();

  for (const it of items || []) {
    const author = it.author || it.user || {};

    let screenName =
      author.username ||
      author.screenName ||
      author.screen_name ||
      author.handle ||
      "";

    const url =
      it.Url ||
      it.URL ||
      it.url ||
      it.tweetUrl ||
      it.link ||
      it.permalink ||
      "";

    if (!screenName && url) {
      const m = /https?:\/\/(?:twitter\.com|x\.com)\/([^\/]+)\//i.exec(url);
      if (m && m[1]) screenName = m[1];
    }

    if (!screenName) continue;

    const key = String(screenName).replace(/^@/, "").toLowerCase();
    const username = String(screenName).replace(/^@/, "");

    const displayName =
      author.name || author.displayName || author.full_name || username;
    const avatar =
      author.profilePicture ||
      author.profile_picture ||
      author.profile_image_url_https ||
      author.profile_image_url ||
      null;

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

    const bio = author.description || author.bio || "";
    const bioLink = author.website || author.url || "";
    const profileUrl =
      author.profileUrl || author.profile_url || `https://x.com/${username}`;
    const verified = Boolean(author.verified || author.isVerified);

    // 改善前: authorId だけ保持（platform_user_id が埋まらず重複判定が不安定）
    // 改善後: Apify確定ソース item.author.id を platformUserId として必ず持たせる
    const userId = author.id || author.id_str || "";
    const platformUserId = it?.author?.id
      ? String(it.author.id)
      : it?.author?.id_str
        ? String(it.author.id_str)
        : null;

    const likes = Number(it.likeCount || it.favorite_count || 0) || 0;
    const comments = Number(it.replyCount || it.reply_count || 0) || 0;
    const plays = Number(it.viewCount || it.view_count || 0) || 0;
    const retweets = Number(it.retweetCount || it.retweet_count || 0) || 0;
    const bookmarks = Number(it.bookmarkCount || it.bookmark_count || 0) || 0;

    // media[0]
    const media0 = Array.isArray(it.media)
      ? it.media[0]
      : Array.isArray(it.medias)
        ? it.medias[0]
        : null;

    const mediaThumb =
      (typeof media0 === "string" ? media0 : null) ||
      media0?.mediaUrl ||
      media0?.media_url ||
      media0?.url ||
      media0?.thumbnailUrl ||
      media0?.thumbnail_url ||
      media0?.preview_image_url ||
      media0?.media_url_https ||
      null;

    if (!byUser.has(key)) {
      byUser.set(key, {
        username,
        fullName: displayName,
        biography: bio,
        followersCount: followers,
        followsCount: following,
        postsCount: 0,
        iconUrl: avatar,
        profilePicUrlHD: avatar,
        profilePicUrl: avatar,
        externalUrl: bioLink,
        bioLink: bioLink,
        profileUrl,
        verified,
        authorId: userId,
        platformUserId,
        latestPosts: [],
        input: inputValue || "",
        _agg: {
          likes: 0,
          comments: 0,
          plays: 0,
          shares: 0,
          collects: 0,
          count: 0,
        },
        _latest: { ts: null, cover: null },
        _hashtags: new Set(),
      });
    }

    const entry = byUser.get(key);
    entry.postsCount += 1;
    entry._agg.likes += likes;
    entry._agg.comments += comments;
    entry._agg.plays += plays;
    entry._agg.shares += retweets;
    entry._agg.collects += bookmarks;
    entry._agg.count += 1;

    // accumulate hashtags from entities.hashtags[].text
    const entitiesHashtags = it.entities?.hashtags;
    const tags = Array.isArray(entitiesHashtags)
      ? entitiesHashtags
          .map((h) => (typeof h === "string" ? h : h?.text || h?.name || ""))
          .filter(Boolean)
      : Array.isArray(it.hashtags)
        ? it.hashtags
            .map((h) => (typeof h === "string" ? h : h?.text || h?.name || ""))
            .filter(Boolean)
        : [];

    for (const t of tags) entry._hashtags.add(t.startsWith("#") ? t : `#${t}`);

    const tsRaw = it.createdAt || it.created_at || null;
    const ts = tsRaw ? new Date(tsRaw).getTime() : -1;
    const curTs = entry._latest.ts ? new Date(entry._latest.ts).getTime() : -1;
    if (ts > curTs) {
      entry._latest.ts = tsRaw;
      entry._latest.cover = mediaThumb;
    }

    if (entry.latestPosts.length < 5) {
      entry.latestPosts.push({
        displayUrl: mediaThumb,
        likesCount: likes,
        commentsCount: comments,
        timestamp: tsRaw,
      });
    }
  }

  const creators = [];
  for (const v of byUser.values()) {
    const cnt = v._agg.count || 0;
    creators.push({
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
      bioLink: v.bioLink,
      profileUrl: v.profileUrl,
      verified: v.verified,
      authorId: v.authorId,
      platformUserId: v.platformUserId,
      latestPosts: v.latestPosts,
      input: v.input || "",
      relatedPostsCount: cnt,
      relatedAvgLikes: cnt ? v._agg.likes / cnt : 0,
      relatedAvgComments: cnt ? v._agg.comments / cnt : 0,
      relatedAvgPlay: cnt ? v._agg.plays / cnt : 0,
      relatedAvgShare: cnt ? v._agg.shares / cnt : 0,
      relatedAvgCollect: cnt ? v._agg.collects / cnt : 0,
      latestRelatedPostAt: v._latest.ts || null,
      relatedThumbs: v.latestPosts.map((p) => p.displayUrl).filter(Boolean),
      relatedHashtagsText: Array.from(v._hashtags).join(" | "),
    });
  }

  return creators;
}
