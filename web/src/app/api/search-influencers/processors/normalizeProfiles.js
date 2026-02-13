export function normalizeProfiles(
  items,
  fallbackUsernames = [],
  platform = "instagram",
) {
  if (platform === "tiktok") {
    return normalizeTikTokProfiles(items, fallbackUsernames);
  }

  // Instagram profiles
  return normalizeInstagramProfiles(items, fallbackUsernames);
}

function firstText(...values) {
  for (const value of values) {
    if (value === null || value === undefined) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return "";
}

function extractInstagramCaption(post) {
  return firstText(
    post?.postCaption,
    post?.caption,
    post?.text,
    post?.title,
    post?.edgeMediaToCaption?.edges?.[0]?.node?.text,
    post?.edge_media_to_caption?.edges?.[0]?.node?.text,
    post?.node?.edge_media_to_caption?.edges?.[0]?.node?.text,
    post?.node?.edgeMediaToCaption?.edges?.[0]?.node?.text,
    post?.captions?.[0]?.text,
  );
}

function extractInstagramOwnerUsername(post) {
  return firstText(
    post?.ownerUsername,
    post?.owner?.username,
    post?.owner?.userName,
    post?.author?.username,
    post?.author?.userName,
    post?.user?.username,
    post?.username,
  );
}

function normalizeTikTokProfiles(items, fallbackUsernames = []) {
  return items.map((p, idx) => {
    const username =
      p.username || p.uniqueId || p.handle || fallbackUsernames[idx] || "";
    const fullName = p.nickname || p.name || "";
    const bio = p.signature || p.bio || p.description || "";
    const followers =
      p.followersCount || p.stats?.followerCount || p.followerCount || 0;
    const following =
      p.followingCount || p.stats?.followingCount || p.followCount || 0;
    const posts = p.videoCount || p.stats?.videoCount || 0;
    const externalUrl = p.bioLink || p.website || "";
    const profilePicUrlHD = p.avatarLarger || p.avatarMedium || null;
    const profilePicUrl = p.avatarThumb || p.avatarMedium || null;

    const rawLatest = Array.isArray(p.recentVideos)
      ? p.recentVideos
      : Array.isArray(p.videos)
        ? p.videos
        : [];
    const latestPosts = rawLatest.slice(0, 5).map((it) => ({
      displayUrl: it.cover || it.video?.cover || it.video?.originCover || null,
      likesCount: it.diggCount || it.likesCount || it.stats?.diggCount || 0,
      commentsCount: it.commentCount || it.stats?.commentCount || 0,
      timestamp: it.createTime || it.createTimeISO || null,
    }));

    return {
      username,
      fullName,
      biography: bio,
      followersCount: Number(followers) || 0,
      followsCount: Number(following) || 0,
      postsCount: Number(posts) || 0,
      isVerified: Boolean(p.verified || p.isVerified),
      externalUrl,
      externalUrls: [],
      profilePicUrlHD,
      profilePicUrl,
      category: p.category || "",
      publicEmail: "",
      latestPosts,
    };
  });
}

function normalizeInstagramProfiles(items, fallbackUsernames = []) {
  return items.map((p, idx) => {
    const username =
      p.username || p.userName || p.profileName || fallbackUsernames[idx] || "";
    const fullName = p.fullName || p.name || "";
    const bio = p.biography || p.bio || p.description || "";
    const followers = p.followersCount || p.followers || p.followerCount || 0;
    const following = p.followsCount || p.following || p.followingCount || 0;
    const posts = p.postsCount || p.mediaCount || 0;
    const isVerified = Boolean(p.isVerified || p.verified);
    const externalUrl = p.externalUrl || p.website || "";
    const externalUrls = Array.isArray(p.externalUrls)
      ? p.externalUrls
      : p.external_url
        ? [p.external_url]
        : [];
    const profilePicUrlHD =
      p.profilePicUrlHD || p.profile_pic_url_hd || p.profilePicUrlHd || null;
    const profilePicUrl =
      p.profilePicUrl ||
      p.profile_pic_url ||
      p.profilePictureUrl ||
      p.profilePic ||
      null;
    const category = p.categoryName || p.category || "";
    const publicEmail = p.publicEmail || p.email || "";

    // --- NEW: platform user id (v1.3 primary key)
    const platformUserId =
      p.platformUserId || p.userId || p.id || p.pk || p.pkId || null;

    // --- NEW: related profiles (Instagram only)
    const rawRelated = Array.isArray(p.relatedProfiles)
      ? p.relatedProfiles
      : Array.isArray(p.related_profiles)
        ? p.related_profiles
        : Array.isArray(p.similarProfiles)
          ? p.similarProfiles
          : Array.isArray(p.similar_profiles)
            ? p.similar_profiles
            : Array.isArray(p.similarAccounts)
              ? p.similarAccounts
              : [];

    const relatedProfiles = rawRelated
      .map((r) => {
        if (!r || typeof r !== "object") return null;
        const rUsername = r.username || r.userName || r.handle || r.profileName;
        if (!rUsername) return null;
        return {
          username: rUsername,
          fullName: r.fullName || r.name || r.displayName || "",
          profileUrl: r.profileUrl || r.url || r.profile_url || "",
          // ✅ fix: include snake_case icon keys from Apify (profile_pic_url, etc.)
          profilePicUrlHD:
            r.profilePicUrlHD ||
            r.profile_pic_url_hd ||
            r.profile_pic_url ||
            r.profile_picture_url ||
            r.profilePicUrl ||
            r.profilePictureUrl ||
            null,
          profilePicUrl:
            r.profilePicUrl ||
            r.profile_pic_url ||
            r.profile_picture_url ||
            r.profilePictureUrl ||
            r.profilePic ||
            null,
          // (optional but safe) keep raw keys so later hosting code can pick them up
          profile_pic_url_hd: r.profile_pic_url_hd || null,
          profile_pic_url: r.profile_pic_url || null,
          profile_picture_url: r.profile_picture_url || null,
          platformUserId:
            r.platformUserId || r.userId || r.id || r.pk || r.pkId || null,
        };
      })
      .filter(Boolean)
      .slice(0, 200);

    // Normalize latest posts if available (up to 12 for Latest12 スナップショット用)
    const rawLatest = Array.isArray(p.latestPosts)
      ? p.latestPosts
      : Array.isArray(p.recentPosts)
        ? p.recentPosts
        : Array.isArray(p.posts)
          ? p.posts
          : [];
    const latestPosts = rawLatest.slice(0, 12).map((it) => {
      const shortcode = it.shortCode || it.shortcode || it.code || null;
      const postId = it.id || it.postId || shortcode || null;
      const postUrl =
        it.url ||
        (shortcode ? `https://www.instagram.com/p/${shortcode}/` : null);
      const ownerUsername = extractInstagramOwnerUsername(it);
      const postCaption = extractInstagramCaption(it);

      return {
        postId,
        postUrl,
        shortcode,
        displayUrl:
          it.displayUrl ||
          it.thumbnailUrl ||
          (Array.isArray(it.imageUrls) && it.imageUrls[0]) ||
          null,
        likesCount: it.likesCount || 0,
        commentsCount: it.commentsCount || 0,
        timestamp: it.timestamp || it.takenAtTimestamp || null,
        ownerUsername,
        postCaption,
      };
    });

    return {
      username,
      fullName,
      biography: bio,
      followersCount: followers,
      followsCount: following,
      postsCount: posts,
      isVerified,
      externalUrl,
      externalUrls,
      profilePicUrlHD,
      profilePicUrl,
      category,
      publicEmail,
      latestPosts,
      platformUserId,
      relatedProfiles,
    };
  });
}
