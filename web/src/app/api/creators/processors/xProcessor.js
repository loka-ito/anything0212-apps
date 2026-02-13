import {
  startActorRun,
  runActorAndGetItemsWithRunId,
} from "@/app/api/search-influencers/apify";
import { hostImages } from "@/app/api/history/imageHosting";
import { upsertRunPosts } from "@/app/api/history/posts/upsert";
import { insertRunCreators } from "@/app/api/history/creators/aggregation";
import { upsertCreatorStrict } from "@/app/api/creators/manual/utils/database";
import {
  normalizeBase,
  safeNonEmptyString,
  safePositiveNumber,
} from "@/app/api/creators/manual/utils/validation";
import { mapXItemsToPosts } from "@/app/api/creators/manual/mappers/xMapper";
import { markCreatorFetchStatus } from "./creatorStatusManager";
import { replaceLatest12PostsForCreator } from "./latest12Manager";

export async function processXItems({
  workspaceId,
  runId,
  creatorId,
  username,
  apifyRunId,
  items,
}) {
  const wid = Number(workspaceId);
  const rid = Number(runId);
  const u = normalizeBase(username, { lower: true });

  const actorId = "apidojo~tweet-scraper";
  const itemsArr = Array.isArray(items) ? items : [];

  const matching = itemsArr.find((it) => {
    const author = it?.author || it?.user || {};
    const handle =
      author.userName ||
      author.username ||
      author.screenName ||
      author.screen_name ||
      author.handle ||
      "";
    return normalizeBase(handle, { lower: true }) === u;
  });

  const author = matching?.author || matching?.user || null;

  let platformUserId = safeNonEmptyString(
    author?.id ||
      author?.id_str ||
      matching?.author?.id ||
      matching?.author?.id_str,
  );

  if (!platformUserId && itemsArr.length > 0) {
    const a0 = itemsArr[0]?.author || itemsArr[0]?.user || null;
    const handle0 =
      a0?.userName ||
      a0?.username ||
      a0?.screenName ||
      a0?.screen_name ||
      a0?.handle ||
      "";
    if (normalizeBase(handle0, { lower: true }) === u) {
      platformUserId = safeNonEmptyString(a0?.id || a0?.id_str);
    }
  }

  if (!platformUserId) {
    await markCreatorFetchStatus({
      workspaceId: wid,
      creatorId,
      status: "failed",
      error: "X の author.id を確定できませんでした",
      apifyActorId: actorId,
      apifyRunId,
    });
    throw new Error("X の author.id を確定できませんでした");
  }

  const profileImageRaw = safeNonEmptyString(
    author?.profilePicture ||
      author?.profile_picture ||
      author?.profile_image_url_https ||
      author?.profile_image_url,
  );

  let hostedProfileImageUrl = null;
  if (profileImageRaw) {
    const map = await hostImages([profileImageRaw]);
    hostedProfileImageUrl = map.get(profileImageRaw) || null;
  }

  const bio = safeNonEmptyString(author?.description || author?.bio);
  const fullName = safeNonEmptyString(author?.name || author?.displayName) || u;

  const followersCount = safePositiveNumber(
    author?.followersCount ||
      author?.followers_count ||
      author?.followers ||
      author?.followerCount,
  );
  const followsCount = safePositiveNumber(
    author?.followingCount ||
      author?.followsCount ||
      author?.friends_count ||
      author?.following,
  );

  const profileUrl = `https://x.com/${encodeURIComponent(u)}`;

  const posts = mapXItemsToPosts(itemsArr, u, hostedProfileImageUrl);
  if (posts.length === 0) {
    await markCreatorFetchStatus({
      workspaceId: wid,
      creatorId,
      status: "failed",
      error: "直近投稿が取得できませんでした",
      apifyActorId: actorId,
      apifyRunId,
    });
    throw new Error("直近投稿が取得できませんでした");
  }

  const creator = await upsertCreatorStrict({
    workspaceId: wid,
    platform: "x",
    username: u,
    platformUserId,
    fullName,
    bio,
    profileImageUrlHosted: hostedProfileImageUrl,
    externalUrl: safeNonEmptyString(author?.website || author?.url),
    profileUrl,
    followersCount,
    followsCount,
    postsCount: null,
  });

  const creatorIdMap = new Map();
  creatorIdMap.set(String(u).toLowerCase(), Number(creator?.id || creatorId));

  await upsertRunPosts(posts, rid, wid, "x", creatorIdMap);

  const creatorPayload = {
    username: u,
    fullName,
    biography: bio,
    followersCount,
    followsCount,
    postsCount: null,
    profilePicUrlHD: hostedProfileImageUrl,
    profilePicUrl: hostedProfileImageUrl,
    iconUrl: hostedProfileImageUrl,
    externalUrl: safeNonEmptyString(author?.website || author?.url),
    profileUrl,
    platformUserId,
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

  await insertRunCreators([creatorPayload], rid, wid, "x", creatorIdMap);
  await replaceLatest12PostsForCreator({
    workspaceId: wid,
    creatorId: Number(creator?.id || creatorId),
    platform: "x",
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
    platform: "x",
    apifyRunId,
    recentPostsSaved: posts.length,
  };
}

export async function processOneX({
  workspaceId,
  runId,
  creatorId,
  username,
  apifyToken,
}) {
  const u = normalizeBase(username, { lower: true });
  const actorId = "apidojo~tweet-scraper";
  const input = {
    handles: [u],
    usernames: [u],
    userHandles: [u],
    handle: u,
    user: u,
    startUrls: [`https://x.com/${u}`],
    maxItems: 5,
    maxTweets: 5,
    limit: 5,
    sort: "Latest",
    includeReplies: true,
    includeRetweets: true,
    mode: "profile",
  };

  const { apifyRunId, items } = await runActorAndGetItemsWithRunId(
    actorId,
    input,
    apifyToken,
  );

  return await processXItems({
    workspaceId,
    runId,
    creatorId,
    username: u,
    apifyRunId,
    items,
  });
}
