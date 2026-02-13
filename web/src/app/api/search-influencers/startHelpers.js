import { maybeSendRunCompletionNotification } from "@/app/api/utils/runCompletionNotifications";

export async function notifyRunCompletionBestEffort({ runId, workspaceId }) {
  if (!runId || !workspaceId) return;
  try {
    await maybeSendRunCompletionNotification({ runId, workspaceId });
  } catch (e) {
    console.error("search-influencers: completion notification failed", e);
  }
}

export function buildCandidates({
  platform,
  type,
  query,
  limitNum,
  hashtagMode,
}) {
  const p = String(platform || "instagram").toLowerCase();
  const t = String(type || "");

  if (p === "instagram") {
    if (t === "account") {
      const username = String(query || "")
        .replace(/^@/, "")
        .trim();

      if (!username) {
        throw new Error("ユーザー名を入力してください");
      }

      const profileUrl = `https://www.instagram.com/${username}/`;

      return [
        {
          actorId: "apify~instagram-tagged-scraper",
          input: {
            username: [username],
            usernames: [username],
            resultsLimit: limitNum,
          },
        },
        {
          actorId: "apify~instagram-tagged-scraper",
          input: {
            username,
            usernames: [username],
            resultsLimit: limitNum,
          },
        },
        {
          actorId: "apify~instagram-scraper",
          input: {
            directUrls: [profileUrl],
            resultsType: "mentions",
            resultsLimit: limitNum,
          },
        },
      ];
    }

    if (t === "hashtag") {
      const mode = hashtagMode === "reels" ? "reels" : "posts";
      const tag = String(query || "")
        .replace(/^#/, "")
        .trim();

      if (!tag) {
        throw new Error("ハッシュタグを入力してください");
      }

      const hashtagUrl = `https://www.instagram.com/explore/tags/${tag}/`;

      return [
        {
          actorId: "apify~instagram-scraper",
          input: {
            directUrls: [hashtagUrl],
            resultsType: mode,
            resultsLimit: limitNum,
          },
        },
        {
          actorId: "apify~instagram-scraper",
          input: {
            search: tag,
            searchType: "hashtag",
            searchLimit: 1,
            resultsType: mode,
            resultsLimit: limitNum,
          },
        },
      ];
    }

    throw new Error(
      "Instagramは「アカウント」または「ハッシュタグ」のみ対応しています",
    );
  }

  if (p === "tiktok") {
    if (t === "keyword") {
      return [
        {
          actorId: "clockworks~tiktok-scraper",
          input: {
            searchQueries: [String(query || "").trim()],
            maxItems: limitNum,
            resultsPerPage: Math.min(limitNum, 100),
            searchSection: "/video",
            searchSorting: "0",
          },
        },
      ];
    }

    if (t === "hashtag") {
      return [
        {
          actorId: "clockworks~tiktok-scraper",
          input: {
            hashtags: [
              String(query || "")
                .replace(/^#/, "")
                .trim(),
            ],
            maxItems: limitNum,
            resultsPerPage: Math.min(limitNum, 100),
            searchSorting: "3",
          },
        },
      ];
    }
  }

  if (p === "youtube") {
    if (t !== "keyword") {
      throw new Error("YouTubeはキーワード検索のみ対応しています");
    }
    return [
      {
        actorId: "streamers~youtube-scraper",
        input: {
          searchQueries: [String(query || "").trim()],
          maxResults: limitNum,
          maxResultStreams: 0,
          maxResultsShorts: 0,
          sortingOrder: "date",
        },
      },
    ];
  }

  if (p === "x") {
    const q =
      t === "hashtag"
        ? `#${String(query || "").replace(/^#/, "")}`
        : String(query || "").trim();
    return [
      {
        actorId: "apidojo~tweet-scraper",
        input: {
          queries: [q],
          searchTerms: [q],
          searchQuery: q,
          search: q,
          mode: "search",
          maxItems: limitNum,
          maxTweets: limitNum,
          limit: limitNum,
          sort: "Latest",
          includeReplies: true,
          includeRetweets: true,
        },
      },
    ];
  }

  throw new Error("未対応のプラットフォームです");
}

export function getPublicBaseUrlFromRequest(request) {
  const envAuthUrl = process.env.AUTH_URL
    ? String(process.env.AUTH_URL).replace(/\/$/, "")
    : null;

  const url = new URL(request.url);

  const protoHeader = request.headers.get("x-forwarded-proto");
  const hostHeader = request.headers.get("x-forwarded-host");
  const host = hostHeader || request.headers.get("host") || url.host;
  const proto = protoHeader || url.protocol.replace(":", "");

  const candidate = host ? `${proto}://${host}` : url.origin;

  const hostStr = host ? String(host) : "";
  const isInternalHost =
    hostStr.includes(".e2b-") ||
    hostStr.includes("e2b-foxtrot.dev") ||
    /^\d+-/.test(hostStr) ||
    hostStr.startsWith("localhost") ||
    hostStr.startsWith("127.0.0.1");

  if (isInternalHost && envAuthUrl) {
    return envAuthUrl;
  }

  return candidate.replace(/\/$/, "");
}

export function buildAdHocWebhooks({ runId, baseUrl }) {
  const secret = process.env.APIFY_WEBHOOK_SECRET;

  if (!baseUrl) {
    return {
      ok: false,
      error:
        "Webhook の送信先URL（この実行環境の origin）を取得できないため、Webhook を設定できません。",
    };
  }

  if (!secret) {
    return {
      ok: false,
      error:
        "APIFY_WEBHOOK_SECRET が未設定のため、バックグラウンド保存（Webhook）が有効化できません。",
    };
  }

  const requestUrl = new URL("/api/apify/webhook", baseUrl);
  const payloadTemplate = `{"runId":${Number(
    runId,
  )},"eventType":{{eventType}},"createdAt":{{createdAt}},"eventData":{{eventData}},"actorRunId":{{resource.id}},"resource":{{resource}}}`;
  const headersTemplate = JSON.stringify({
    "x-ulka-webhook-secret": secret,
  });

  return {
    ok: true,
    webhookTarget: new URL("/api/apify/webhook", baseUrl).toString(),
    webhooks: [
      {
        eventTypes: ["ACTOR.RUN.SUCCEEDED"],
        requestUrl: requestUrl.toString(),
        payloadTemplate,
        headersTemplate,
        idempotencyKey: `search_run_${runId}_succeeded`,
      },
      {
        eventTypes: [
          "ACTOR.RUN.FAILED",
          "ACTOR.RUN.ABORTED",
          "ACTOR.RUN.TIMED_OUT",
        ],
        requestUrl: requestUrl.toString(),
        payloadTemplate,
        headersTemplate,
        idempotencyKey: `search_run_${runId}_failed`,
      },
    ],
  };
}
