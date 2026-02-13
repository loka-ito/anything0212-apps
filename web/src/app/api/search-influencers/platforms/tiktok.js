import { runActorAndGetItems } from "../apify";

export async function searchTikTok(type, query, limitNum, apiToken) {
  const actorId = "clockworks~tiktok-scraper";
  let items = [];

  if (type === "keyword") {
    const input = {
      searchQueries: [query.trim()],
      maxItems: limitNum,
      // Apify requires one of: "", "/video", "/user". Use "/video" for keyword searches of videos.
      searchSection: "/video",
      // ✅ requirement: use Search sorting = "3" (instead of default "0")
      searchSorting: "0",
    };
    items = await runActorAndGetItems(actorId, input, apiToken);
  } else if (type === "hashtag") {
    const input = {
      hashtags: [query.replace(/^#/, "").trim()],
      maxItems: limitNum,
      // Do not set searchSection for hashtag mode per actor docs
      // ✅ requirement: use Search sorting = "3" (instead of default "0")
      searchSorting: "0",
    };
    items = await runActorAndGetItems(actorId, input, apiToken);
  } else {
    throw new Error("無効な検索タイプです");
  }

  return items;
}
