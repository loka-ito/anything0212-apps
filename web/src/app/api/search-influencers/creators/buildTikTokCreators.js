export function buildTikTokCreators(items) {
  const byUser = new Map(); // username(lower) -> aggregator
  for (const it of items || []) {
    const author = it.authorMeta || it.author || it.user || {};
    const username =
      author.name ||
      author.uniqueId ||
      author.username ||
      it.authorUsername ||
      "";
    if (!username) continue;
    const key = String(username).toLowerCase();

    const nick = author.nickName || author.nickname || author.name || "";
    const avatar =
      author.avatar ||
      author.avatarLarger ||
      author.avatarMedium ||
      author.avatarThumb ||
      null;
    const fans =
      Number(
        author.fans ||
          author.followerCount ||
          author.fansCount ||
          it.stats?.followerCount ||
          0,
      ) || 0;
    const following =
      Number(
        author.following || author.followingCount || author.followCount || 0,
      ) || 0;
    const bio = author.signature || author.bio || author.description || "";
    const bioLink = author.bioLink || author.website || "";
    const profileUrl =
      author.profileUrl || `https://www.tiktok.com/@${username}`;
    const verified = Boolean(author.verified || author.isVerified);
    const friends = Number(author.friends || author.friendCount || 0) || 0;
    const videoCount =
      Number(
        author.video || author.videoCount || author.stats?.videoCount || 0,
      ) || 0;
    const heartCount = Number(author.heart || author.heartCount || 0) || 0;
    const avgHeart = videoCount > 0 ? heartCount / videoCount : 0;
    const roomId = author.roomId || "";
    const commerceUser = Boolean(author.commerceUserInfo?.commerceUser);
    const ttSeller = Boolean(author.ttSeller);

    // 改善前: authorId だけ保持（platform_user_id が埋まらず重複判定が不安定）
    // 改善後: Apify確定ソース item.authorMeta.id を platformUserId として必ず持たせる
    const authorId = author.id || "";
    const platformUserId = it?.authorMeta?.id ? String(it.authorMeta.id) : null;

    const createTimeISO =
      it.createTimeISO || it.createTime || it.timestamp || null;
    const likes =
      Number(it.diggCount || it.likesCount || it.stats?.diggCount || 0) || 0;
    const comments =
      Number(it.commentCount || it.stats?.commentCount || 0) || 0;
    const plays = Number(it.playCount || it.stats?.playCount || 0) || 0;
    const shares = Number(it.shareCount || it.stats?.shareCount || 0) || 0;
    const collects =
      Number(it.collectCount || it.stats?.collectCount || 0) || 0;
    const cover =
      it.videoMeta?.coverUrl ||
      it.cover ||
      it.video?.cover ||
      it.video?.originCover ||
      null;

    if (!byUser.has(key)) {
      byUser.set(key, {
        username,
        fullName: nick,
        nickName: nick,
        biography: bio,
        followersCount: fans,
        followsCount: following,
        postsCount: 0,
        iconUrl: avatar,
        profilePicUrlHD: avatar,
        profilePicUrl: avatar,
        externalUrl: bioLink || "",
        bioLink: bioLink || "",
        profileUrl,
        verified,
        friendsCount: friends,
        videoCount,
        heartCount,
        avgHeart,
        roomId,
        commerceUser,
        ttSeller,
        authorId,
        platformUserId,
        latestPosts: [],
        _agg: {
          likes: 0,
          comments: 0,
          plays: 0,
          shares: 0,
          collects: 0,
          count: 0,
        },
        _latest: { ts: createTimeISO, cover },
      });
    }
    const entry = byUser.get(key);
    entry.postsCount += 1;
    entry._agg.likes += likes;
    entry._agg.comments += comments;
    entry._agg.plays += plays;
    entry._agg.shares += shares;
    entry._agg.collects += collects;
    entry._agg.count += 1;
    // track latest
    const curTs = entry._latest.ts ? new Date(entry._latest.ts).getTime() : -1;
    const ts = createTimeISO ? new Date(createTimeISO).getTime() : -1;
    if (ts > curTs) {
      entry._latest.ts = createTimeISO || null;
      entry._latest.cover = cover || null;
    }
    if (entry.latestPosts.length < 5) {
      entry.latestPosts.push({
        displayUrl: cover || null,
        likesCount: likes,
        commentsCount: comments,
        timestamp: createTimeISO || null,
      });
    }
  }

  const creators = [];
  for (const v of byUser.values()) {
    const cnt = v._agg.count || 0;
    creators.push({
      username: v.username,
      fullName: v.fullName,
      nickName: v.nickName,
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
      friendsCount: v.friendsCount,
      videoCount: v.videoCount,
      heartCount: v.heartCount,
      avgHeart: v.avgHeart,
      roomId: v.roomId,
      commerceUser: v.commerceUser,
      ttSeller: v.ttSeller,
      authorId: v.authorId,
      platformUserId: v.platformUserId,
      latestPosts: v.latestPosts,
      relatedPostsCount: cnt,
      relatedAvgLikes: cnt ? v._agg.likes / cnt : 0,
      relatedAvgComments: cnt ? v._agg.comments / cnt : 0,
      relatedAvgPlay: cnt ? v._agg.plays / cnt : 0,
      relatedAvgShare: cnt ? v._agg.shares / cnt : 0,
      relatedAvgCollect: cnt ? v._agg.collects / cnt : 0,
      latestRelatedPostAt: v._latest.ts || null,
      relatedThumbs: v.latestPosts.map((p) => p.displayUrl).filter(Boolean),
    });
  }

  return creators;
}
