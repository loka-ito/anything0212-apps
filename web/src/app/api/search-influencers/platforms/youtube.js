import { runActorAndGetItems } from "../apify";

export async function searchYouTube(type, query, limitNum, apiToken) {
  if (type !== "keyword") {
    throw new Error("YouTubeはキーワード検索のみ対応しています");
  }

  const actorId = "streamers~youtube-scraper";
  const input = {
    searchQueries: [query.trim()],
    maxResults: limitNum,
    maxResultStreams: 0,
    maxResultsShorts: 0,
    // Actor仕様: デフォルトで最新の投稿日順で取得
    sortingOrder: "date",
  };

  const items = await runActorAndGetItems(actorId, input, apiToken);
  return items;
}
