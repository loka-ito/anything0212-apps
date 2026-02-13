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
import { mapTikTokItemsToPosts } from "@/app/api/creators/manual/mappers/tiktokMapper";
import {
  markCreatorFetchStatus,
  setCreatorsApifyRun,
} from "./creatorStatusManager";
import { replaceLatest12PostsForCreator } from "./latest12Manager";

export async function processTikTokItems({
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
  const profileUrl = `https://www.tiktok.com/@${encodeURIComponent(u)}`;

  const actorId = "clockworks~tiktok-scraper";
  const itemsArr = Array.isArray(items) ? items : [];

  const matching = itemsArr.find((it) => {
    const author = it.authorMeta || it.author || it.user || {};
    const uname =
      author.name ||
      author.uniqueId ||
      author.username ||
      it.authorUsername ||
      "";
    return normalizeBase(uname, { lower: true }) === u;
  });

  const author =
    matching?.authorMeta || matching?.author || matching?.user || null;

  const platformUserId = safeNonEmptyString(
    matching?.authorMeta?.id || author?.id,
  );

  if (!platformUserId) {
    await markCreatorFetchStatus({
      workspaceId: wid,
      creatorId,
      status: "failed",
      error: "TikTok の authorMeta.id を確定できませんでした",
      apifyActorId: actorId,
      apifyRunId,
    });
    throw new Error("TikTok の authorMeta.id を確定できませんでした");
  }

  const profileImageRaw = safeNonEmptyString(
    author?.avatar ||
      author?.avatarLarger ||
      author?.avatarMedium ||
      author?.avatarThumb,
  );

  let hostedProfileImageUrl = null;
  if (profileImageRaw) {
    const map = await hostImages([profileImageRaw]);
    hostedProfileImageUrl = map.get(profileImageRaw) || null;
  }

  const bio = safeNonEmptyString(
    author?.signature || author?.bio || author?.description,
  );
  const fullName =
    safeNonEmptyString(author?.nickName || author?.nickname) || u;

  const followersCount = safePositiveNumber(
    author?.fans || author?.followerCount || author?.fansCount,
  );
  const followsCount = safePositiveNumber(
    author?.following || author?.followingCount || author?.followCount,
  );
  const postsCount = safePositiveNumber(
    author?.video || author?.videoCount || author?.stats?.videoCount,
  );

  const posts = mapTikTokItemsToPosts(itemsArr, u, hostedProfileImageUrl);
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
    platform: "tiktok",
    username: u,
    platformUserId,
    fullName,
    bio,
    profileImageUrlHosted: hostedProfileImageUrl,
    externalUrl: safeNonEmptyString(author?.bioLink || author?.website),
    profileUrl,
    followersCount,
    followsCount,
    postsCount,
  });

  const creatorIdMap = new Map();
  creatorIdMap.set(String(u).toLowerCase(), Number(creator?.id || creatorId));

  await upsertRunPosts(posts, rid, wid, "tiktok", creatorIdMap);

  const creatorPayload = {
    username: u,
    fullName,
    biography: bio,
    followersCount,
    followsCount,
    postsCount,
    profilePicUrlHD: hostedProfileImageUrl,
    profilePicUrl: hostedProfileImageUrl,
    iconUrl: hostedProfileImageUrl,
    externalUrl: safeNonEmptyString(author?.bioLink || author?.website),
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

  await insertRunCreators([creatorPayload], rid, wid, "tiktok", creatorIdMap);
  await replaceLatest12PostsForCreator({
    workspaceId: wid,
    creatorId: Number(creator?.id || creatorId),
    platform: "tiktok",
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
    platform: "tiktok",
    apifyRunId,
    recentPostsSaved: posts.length,
  };
}

export async function processOneTikTok({
  workspaceId,
  runId,
  creatorId,
  username,
  apifyToken,
}) {
  const u = normalizeBase(username, { lower: true });
  const actorId = "clockworks~tiktok-scraper";
  const profileUrl = `https://www.tiktok.com/@${encodeURIComponent(u)}`;

  const input = {
    profiles: [profileUrl],
    startUrls: [profileUrl],
    profileUrls: [profileUrl],
    usernames: [u],
    maxItems: 5,
    resultsPerPage: 5,
  };

  const { apifyRunId, items } = await runActorAndGetItemsWithRunId(
    actorId,
    input,
    apifyToken,
  );

  return await processTikTokItems({
    workspaceId,
    runId,
    creatorId,
    username: u,
    apifyRunId,
    items,
  });
}
