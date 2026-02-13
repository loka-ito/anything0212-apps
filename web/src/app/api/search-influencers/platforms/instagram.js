import { runActorAndGetItems } from "../apify";

export async function searchInstagram(
  type,
  query,
  limitNum,
  hashtagMode,
  apiToken,
) {
  let items = [];

  if (type === "account") {
    const actorTagged = "apify~instagram-tagged-scraper";
    const username = query.replace(/^@/, "").trim();

    try {
      items = await runActorAndGetItems(
        actorTagged,
        {
          // actor のバージョン差分（required field が username の場合）に備えて両方渡す
          username,
          usernames: [username],
          resultsLimit: limitNum,
        },
        apiToken,
      );
    } catch (primaryErr) {
      console.error(
        "instagram-tagged-scraper failed, falling back to instagram-scraper mentions:",
        primaryErr,
      );
      const actorGeneric = "apify~instagram-scraper";
      const profileUrl = `https://www.instagram.com/${username}/`;
      try {
        items = await runActorAndGetItems(
          actorGeneric,
          {
            directUrls: [profileUrl],
            resultsType: "mentions",
            resultsLimit: limitNum,
          },
          apiToken,
        );
      } catch (fallbackErr) {
        throw new Error(
          `@アカウントの取得に失敗しました。Tagged Scraper: ${primaryErr.message} / Fallback: ${fallbackErr.message}`,
        );
      }
    }
  } else if (type === "hashtag") {
    const actorId = "apify~instagram-scraper";
    const mode = hashtagMode === "reels" ? "reels" : "posts"; // default posts
    const tag = query.replace(/^#/, "").trim();
    const hashtagUrl = `https://www.instagram.com/explore/tags/${tag}/`;

    // prefer directUrls for deterministic hashtag scraping
    try {
      items = await runActorAndGetItems(
        actorId,
        {
          directUrls: [hashtagUrl],
          resultsType: mode,
          resultsLimit: limitNum,
        },
        apiToken,
      );
    } catch (e) {
      // fallback to search schema
      items = await runActorAndGetItems(
        actorId,
        {
          search: tag,
          searchType: "hashtag",
          searchLimit: 1,
          resultsType: mode,
          resultsLimit: limitNum,
        },
        apiToken,
      );
    }
  } else if (type === "keyword") {
    const actorId = "apify~instagram-scraper";
    const q = String(query || "").trim();
    items = await runActorAndGetItems(
      actorId,
      {
        search: q,
        searchType: "hashtag",
        searchLimit: 1,
        resultsType: "posts",
        resultsLimit: limitNum,
      },
      apiToken,
    );
  } else {
    throw new Error("無効な検索タイプです");
  }

  return items;
}

export async function fetchInstagramProfiles(usernames, apiToken) {
  const actorId = "apify~instagram-profile-scraper";
  const items = await runActorAndGetItems(
    actorId,
    {
      usernames,
    },
    apiToken,
  );
  return items;
}
