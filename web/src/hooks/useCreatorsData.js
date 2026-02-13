import { useMemo } from "react";

export function useCreatorsData(profiles = [], relatedPosts = []) {
  const baseRows = useMemo(() => {
    const posts = Array.isArray(relatedPosts) ? relatedPosts : [];
    const isYouTube = posts.some((p) => p.sourcePlatform === "youtube");

    if (isYouTube) {
      // --- iconUrl should prefer hosted/profile values (run_creators / search_runs.creators), with safe fallbacks
      const profileIconByUsername = new Map();
      for (const p of profiles || []) {
        const uname = (p.username || p.userName || "").toLowerCase();
        if (!uname) continue;
        const icon =
          p.profile_image_hosted_url ||
          p.profile_image_url ||
          p.profilePicUrlHD ||
          p.profilePicUrl ||
          p.profileImageUrl ||
          p.iconUrl ||
          null;
        if (icon) profileIconByUsername.set(uname, icon);
      }

      const pickIconUrl = (row) => {
        if (!row || typeof row !== "object") return null;
        return (
          row.profile_image_hosted_url ||
          row.profile_image_url ||
          row.channelThumbnailUrl ||
          row.profileImageUrl ||
          null
        );
      };

      // Build creators from YouTube posts grouped by channelId
      const byChannel = new Map();
      for (const r of posts) {
        const channelId = r.ownerId || r.channelId || "";
        if (!channelId) continue;
        const username = (
          r.channelUsername ||
          r.ownerUsername ||
          ""
        ).toLowerCase();
        const key = channelId || username;

        const iconUrl =
          (username ? profileIconByUsername.get(username) : null) ||
          pickIconUrl(r) ||
          null;

        if (!byChannel.has(key)) {
          byChannel.set(key, {
            username: r.channelUsername || r.ownerUsername || "",
            fullName: r.channelName || r.ownerFullName || "",
            biography: "",
            followersCount: Number(r.numberOfSubscribers || 0) || 0,
            followsCount: 0,
            relatedPostsCount: 0,
            latestRelatedPostAt: null,
            relatedAvgPlay: 0,
            relatedAvgLikes: 0,
            relatedAvgComments: 0,
            relatedThumbs: [],
            relatedHashtags: new Set(),
            externalUrl:
              r.channelUrl ||
              (r.channelUsername
                ? `https://www.youtube.com/@${r.channelUsername}`
                : ""),
            // ✅ FIX
            iconUrl,
            input: r.input || "",
            channelId,
          });
        }
        const entry = byChannel.get(key);
        entry.relatedPostsCount += 1;
        // latest date
        const ts = r.date || r.postDate || null;
        if (
          !entry.latestRelatedPostAt ||
          (ts && new Date(ts) > new Date(entry.latestRelatedPostAt))
        ) {
          entry.latestRelatedPostAt = ts;
        }
        // collect thumbnails (prefer hosted)
        const thumb =
          r.display_hosted_url ||
          r.thumbnail_hosted_url ||
          r.thumbnailUrl ||
          r.displayUrl ||
          null;
        if (thumb && entry.relatedThumbs.length < 5) {
          entry.relatedThumbs.push(thumb);
        }
        // accumulate for averages
        entry.relatedAvgPlay += Number(r.viewCount || 0) || 0;
        entry.relatedAvgLikes += Number(r.likes || r.likesCount || 0) || 0;
        entry.relatedAvgComments += Number(r.commentsCount || 0) || 0;
        // hashtags union
        const hs = Array.isArray(r.hashtags)
          ? r.hashtags
          : (r.hashtagsString || "")
              .split("|")
              .map((x) => x.trim())
              .filter(Boolean);
        for (const h of hs) {
          entry.relatedHashtags.add(h.startsWith("#") ? h : `#${h}`);
        }
        // overwrite better icon if available later
        if (!entry.iconUrl) {
          entry.iconUrl = iconUrl;
        }
      }

      const out = [];
      for (const v of byChannel.values()) {
        const count = v.relatedPostsCount || 0;
        out.push({
          username: v.username,
          fullName: v.fullName,
          biography: v.biography,
          followersCount: v.followersCount,
          followsCount: v.followsCount,
          relatedPostsCount: v.relatedPostsCount,
          latestRelatedPostAt: v.latestRelatedPostAt,
          relatedAvgPlay: count ? v.relatedAvgPlay / count : 0,
          relatedAvgLikes: count ? v.relatedAvgLikes / count : 0,
          relatedAvgComments: count ? v.relatedAvgComments / count : 0,
          relatedThumbs: v.relatedThumbs,
          relatedHashtagsText: Array.from(v.relatedHashtags).join(" | "),
          externalUrl: v.externalUrl,
          iconUrl: v.iconUrl,
          input: v.input,
          channelId: v.channelId,
        });
      }
      return out;
    }

    const byUser = new Map();
    for (const p of profiles) {
      const username = p.username || p.userName || "";
      if (!username) continue;
      const followers = Number(p.followersCount ?? p.followers ?? 0) || 0;
      const follows = Number(p.followsCount ?? p.following ?? 0) || 0;

      const related = (relatedPosts || []).filter(
        (r) => (r.ownerUsername || "").toLowerCase() === username.toLowerCase(),
      );

      // related posts metrics
      const relatedCount = related.length;
      let latestRelatedTs = null;
      let relLikesTotal = 0;
      let relCommentsTotal = 0;
      let relPlaysTotal = 0;
      let relSharesTotal = 0;
      let relCollectsTotal = 0;
      let relatedThumbs = [];

      if (relatedCount > 0) {
        // sort by postDate desc
        const sorted = related
          .slice()
          .sort(
            (a, b) =>
              (new Date(b.postDate || 0).getTime() || 0) -
              (new Date(a.postDate || 0).getTime() || 0),
          );
        const newest = sorted[0];
        latestRelatedTs = newest?.postDate || null;
        // hosted優先で最大5件
        relatedThumbs = sorted
          .map(
            (it) =>
              it.display_hosted_url ||
              it.thumbnail_hosted_url ||
              it.displayUrl ||
              it.thumbnailUrl,
          )
          .filter(Boolean)
          .slice(0, 5);

        for (const r of related) {
          relLikesTotal += Number(r.likesCount || 0);
          relCommentsTotal += Number(r.commentsCount || 0);
          relPlaysTotal += Number(r.playCount || 0);
          relSharesTotal += Number(r.shareCount || 0);
          relCollectsTotal += Number(r.collectCount || 0);
        }
      }

      const relAvgLikes = relatedCount ? relLikesTotal / relatedCount : 0;
      const relAvgComments = relatedCount ? relCommentsTotal / relatedCount : 0;
      const relAvgEng = relAvgLikes + relAvgComments;
      const relAvgEngRate = followers > 0 ? relAvgEng / followers : null;
      const relAvgPlay = relatedCount ? relPlaysTotal / relatedCount : 0;
      const relAvgShare = relatedCount ? relSharesTotal / relatedCount : 0;
      const relAvgCollect = relatedCount ? relCollectsTotal / relatedCount : 0;

      // latestPosts metrics from profile
      const latestPosts = Array.isArray(p.latestPosts) ? p.latestPosts : [];
      const demo12Thumbs = latestPosts
        .slice(0, 5)
        .map((it) => it.display_hosted_url || it.displayUrl)
        .filter(Boolean);
      let lpLikes = 0;
      let lpComments = 0;
      for (const it of latestPosts) {
        lpLikes += Number(it.likesCount || 0);
        lpComments += Number(it.commentsCount || 0);
      }
      const lpCount = latestPosts.length || 0;
      const lpAvgLikes = lpCount ? lpLikes / lpCount : 0;
      const lpAvgComments = lpCount ? lpComments / lpCount : 0;
      const lpAvgEng = lpAvgLikes + lpAvgComments;
      const lpAvgEngRate = followers > 0 ? lpAvgEng / followers : null;

      byUser.set(username, {
        iconUrl:
          p.profile_image_hosted_url ||
          p.iconUrl ||
          p.profilePicUrlHD ||
          p.profilePicUrl ||
          null,
        username,
        fullName: p.fullName || "",
        nickName: p.nickName || p.fullName || "",
        biography: p.biography || p.bio || "",
        externalUrl:
          p.externalUrl ||
          (Array.isArray(p.externalUrls) && p.externalUrls[0]) ||
          "",
        bioLink: p.bioLink || "",
        profileUrl: p.profileUrl || "",
        verified: Boolean(p.verified),
        commerceUser: Boolean(p.commerceUser),
        ttSeller: Boolean(p.ttSeller),
        authorId: p.authorId || "",
        friendsCount: Number(p.friendsCount || 0) || 0,
        videoCount: Number(p.videoCount || 0) || 0,
        heartCount: Number(p.heartCount || 0) || 0,
        avgHeart: Number(p.avgHeart || 0) || 0,
        roomId: p.roomId || "",
        followersCount: followers,
        followsCount: follows,
        // Instagramで使っていたFF比は followers / follows だったが、
        // 表示はテーブル側で follows / followers (%) を計算する
        ffRatio: follows > 0 ? followers / follows : null,
        relatedPostsCount: relatedCount,
        latestRelatedPostAt: latestRelatedTs,
        relatedAvgEng: relAvgEng,
        relatedAvgEngRate: relAvgEngRate,
        relatedAvgLikes: relAvgLikes,
        relatedAvgComments: relAvgComments,
        relatedAvgPlay: relAvgPlay,
        relatedAvgShare: relAvgShare,
        relatedAvgCollect: relAvgCollect,
        relatedThumbs: relatedThumbs,
        latest12Thumbs: demo12Thumbs,
        latestAvgEng: lpAvgEng,
        latestAvgEngRate: lpAvgEngRate,
        latestAvgLikes: lpAvgLikes,
        latestAvgComments: lpAvgComments,
      });
    }
    return Array.from(byUser.values());
  }, [profiles, relatedPosts]);

  return baseRows;
}
