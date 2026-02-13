import { runActorAndGetItemsWithRunId } from "@/app/api/search-influencers/apify";
import { hostImages } from "@/app/api/history/imageHosting";
import { upsertRunPosts } from "@/app/api/history/posts/upsert";
import { insertRunCreators } from "@/app/api/history/creators/aggregation";
import { upsertCreatorStrict } from "@/app/api/creators/manual/utils/database";
import { parseYouTubeInput } from "@/app/api/creators/manual/utils/youtube";
import {
  safeNonEmptyString,
  safeCountNumber,
} from "@/app/api/creators/manual/utils/validation";
import { mapYouTubeChannelItemsToPosts } from "@/app/api/creators/manual/mappers/youtubeMapper";
import { markCreatorFetchStatus } from "./creatorStatusManager";
import { replaceLatest12PostsForCreator } from "./latest12Manager";

export async function processYouTubeItems({
  workspaceId,
  runId,
  creatorId,
  username,
  apifyRunId,
  items,
  runCreatedAt,
}) {
  const wid = Number(workspaceId);
  const rid = Number(runId);

  const parsed = parseYouTubeInput(username);
  if (!parsed.ok) {
    await markCreatorFetchStatus({
      workspaceId: wid,
      creatorId,
      status: "failed",
      error: parsed.message || "YouTube input invalid",
      apifyActorId: null,
      apifyRunId: null,
    });
    throw new Error(parsed.message || "YouTube input invalid");
  }

  const actorId = "streamers~youtube-channel-scraper";

  const itemsArr = Array.isArray(items) ? items : [];
  const about =
    itemsArr.find((it) => it?.aboutChannelInfo)?.aboutChannelInfo ||
    itemsArr[0]?.aboutChannelInfo ||
    null;

  const channelId = safeNonEmptyString(
    about?.channelId || itemsArr?.[0]?.channelId || itemsArr?.[0]?.ChannelId,
  );

  if (!channelId) {
    await markCreatorFetchStatus({
      workspaceId: wid,
      creatorId,
      status: "failed",
      error: "YouTube の channelId を確定できませんでした",
      apifyActorId: actorId,
      apifyRunId,
    });
    throw new Error("YouTube の channelId を確定できませんでした");
  }

  const handleRaw = safeNonEmptyString(
    about?.channelHandle || about?.channelUsername || about?.handle,
  );
  const handleNoAt = handleRaw ? String(handleRaw).replace(/^@/, "") : "";
  const u = handleNoAt || channelId;

  const profileImageRaw = safeNonEmptyString(
    about?.channelAvatarUrl ||
      about?.channelThumbnailUrl ||
      about?.avatarUrl ||
      about?.thumbnailUrl,
  );

  let hostedProfileImageUrl = null;
  if (profileImageRaw) {
    const map = await hostImages([profileImageRaw]);
    hostedProfileImageUrl = map.get(profileImageRaw) || null;
  }

  const followersCountRaw =
    about?.numberOfSubscribers ??
    about?.channelSubscriberCount ??
    about?.subscriberCount ??
    about?.channelSubscriberCountText ??
    about?.subscriberCountText ??
    about?.subscribersText ??
    null;
  const postsCountRaw =
    about?.channelTotalVideos ??
    about?.channelVideoCount ??
    about?.videoCount ??
    about?.channelVideoCountText ??
    about?.videoCountText ??
    null;

  const followersCountParsed = safeCountNumber(followersCountRaw);
  const postsCountParsed = safeCountNumber(postsCountRaw);

  const profileUrl = handleNoAt
    ? `https://www.youtube.com/@${encodeURIComponent(handleNoAt)}`
    : `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`;

  const creator = await upsertCreatorStrict({
    workspaceId: wid,
    platform: "youtube",
    username: u,
    platformUserId: channelId,
    fullName: safeNonEmptyString(about?.channelName) || u,
    bio: safeNonEmptyString(about?.channelDescription),
    profileImageUrlHosted: hostedProfileImageUrl,
    externalUrl: null,
    profileUrl,
    followersCount: followersCountParsed,
    followsCount: null,
    postsCount: postsCountParsed,
  });

  const posts = mapYouTubeChannelItemsToPosts(
    itemsArr,
    about,
    u,
    hostedProfileImageUrl,
    runCreatedAt,
  );

  if (posts.length === 0) {
    await markCreatorFetchStatus({
      workspaceId: wid,
      creatorId: Number(creator?.id || creatorId),
      status: "failed",
      error: "直近動画が取得できませんでした",
      apifyActorId: actorId,
      apifyRunId,
    });
    throw new Error("直近動画が取得できませんでした");
  }

  const creatorIdMap = new Map();
  creatorIdMap.set(String(u).toLowerCase(), Number(creator?.id || creatorId));

  await upsertRunPosts(posts, rid, wid, "youtube", creatorIdMap);

  const creatorPayload = {
    username: u,
    fullName: safeNonEmptyString(about?.channelName) || u,
    biography: safeNonEmptyString(about?.channelDescription),
    followersCount: followersCountParsed,
    followsCount: null,
    postsCount: postsCountParsed,
    profilePicUrlHD: hostedProfileImageUrl,
    profilePicUrl: hostedProfileImageUrl,
    iconUrl: hostedProfileImageUrl,
    externalUrl: null,
    profileUrl,
    platformUserId: channelId,
    latestPosts: posts.map((p) => ({
      displayUrl: p.thumbnailUrl || null,
      likesCount:
        p.likesCount === null || p.likesCount === undefined
          ? null
          : Number.isFinite(Number(p.likesCount))
            ? Number(p.likesCount)
            : null,
      commentsCount:
        p.commentsCount === null || p.commentsCount === undefined
          ? null
          : Number.isFinite(Number(p.commentsCount))
            ? Number(p.commentsCount)
            : null,
      timestamp: p.postDate || null,
    })),
  };

  await insertRunCreators([creatorPayload], rid, wid, "youtube", creatorIdMap);
  await replaceLatest12PostsForCreator({
    workspaceId: wid,
    creatorId: Number(creator?.id || creatorId),
    platform: "youtube",
    posts,
  });

  await markCreatorFetchStatus({
    workspaceId: wid,
    creatorId: Number(creator?.id || creatorId),
    status: "succeeded",
    error: null,
    apifyActorId: actorId,
    apifyRunId,
  });

  return {
    creatorId: Number(creator?.id || creatorId),
    username: u,
    platform: "youtube",
    apifyRunId,
    recentPostsSaved: posts.length,
  };
}

export async function processOneYouTube({
  workspaceId,
  runId,
  creatorId,
  username,
  apifyToken,
  runCreatedAt,
}) {
  const parsed = parseYouTubeInput(username);
  if (!parsed.ok) {
    throw new Error(parsed.message || "YouTube input invalid");
  }

  const actorId = "streamers~youtube-channel-scraper";
  const input = {
    startUrls: [{ url: parsed.startUrl, method: "GET" }],
    maxResults: 5,
    maxResultsShorts: 0,
    maxResultStreams: 0,
    sortVideosBy: "NEWEST",
  };

  const { apifyRunId, items } = await runActorAndGetItemsWithRunId(
    actorId,
    input,
    apifyToken,
  );

  return await processYouTubeItems({
    workspaceId,
    runId,
    creatorId,
    username,
    apifyRunId,
    items,
    runCreatedAt,
  });
}
