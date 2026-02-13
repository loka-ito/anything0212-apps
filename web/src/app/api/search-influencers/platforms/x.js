import { runActorAndGetItems } from "../apify";

// X (Twitter) via Apify apidojo/tweet-scraper
export async function searchX(type, query, limitNum, apiToken) {
  const actorId = "apidojo~tweet-scraper"; // apify store: apidojo/tweet-scraper

  // Build a permissive input to maximize compatibility across actor versions
  const q =
    type === "hashtag"
      ? `#${String(query || "").replace(/^#/, "")}`
      : String(query || "").trim();
  const input = {
    // common search fields used by variants
    queries: [q],
    searchTerms: [q],
    searchQuery: q,
    search: q,
    mode: "search",

    // limits (actor may pick one of these)
    maxItems: limitNum,
    maxTweets: limitNum,
    limit: limitNum,

    // other common flags (safe defaults)
    sort: "Latest",
    includeReplies: true,
    includeRetweets: true,
  };

  const items = await runActorAndGetItems(actorId, input, apiToken);
  return items;
}
