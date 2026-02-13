import { startActorRun } from "@/app/api/search-influencers/apify";
import { normalizeBase } from "@/app/api/creators/manual/utils/validation";
import { parseYouTubeInput } from "@/app/api/creators/manual/utils/youtube";
import {
  setCreatorsApifyRun,
  requeueCreators,
  markCreatorFetchStatus,
} from "./creatorStatusManager";

export async function processManualCreatorsForPlatform({
  workspaceId,
  runId,
  platform,
  claimed,
  apifyToken,
  concurrency,
  maxAttempts,
  webhooks,
}) {
  const wid = Number(workspaceId);
  const rid = Number(runId);
  const p = String(platform || "").toLowerCase();

  const list = Array.isArray(claimed) ? claimed : [];

  const results = [];
  const errors = [];

  const limit = Math.max(1, Math.min(Number(concurrency) || 10, 25));
  let index = 0;

  const workers = Array.from({ length: Math.min(limit, list.length) }).map(
    async () => {
      while (index < list.length) {
        const current = list[index];
        index += 1;

        const creatorId = Number(current?.id);
        const username = String(current?.username || "").trim();
        const attempt = Number(current?.fetch_attempts || 1);
        const maxTry = Number(maxAttempts) || 5;

        try {
          if (!creatorId || !username) {
            throw new Error("invalid claimed creator row");
          }

          if (p === "tiktok") {
            const u = normalizeBase(username, { lower: true });
            const profileUrl = `https://www.tiktok.com/@${encodeURIComponent(
              u,
            )}`;
            const actorId = "clockworks~tiktok-scraper";
            const input = {
              profiles: [profileUrl],
              startUrls: [profileUrl],
              profileUrls: [profileUrl],
              usernames: [u],
              maxItems: 5,
              resultsPerPage: 5,
            };

            const apifyRunId = await startActorRun(actorId, input, apifyToken, {
              webhooks,
            });

            await setCreatorsApifyRun({
              workspaceId: wid,
              creatorIds: [creatorId],
              apifyActorId: actorId,
              apifyRunId,
            });

            results.push({
              creatorId,
              username: u,
              platform: "tiktok",
              apifyRunId,
              started: true,
            });
          } else if (p === "x") {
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

            const apifyRunId = await startActorRun(actorId, input, apifyToken, {
              webhooks,
            });

            await setCreatorsApifyRun({
              workspaceId: wid,
              creatorIds: [creatorId],
              apifyActorId: actorId,
              apifyRunId,
            });

            results.push({
              creatorId,
              username: u,
              platform: "x",
              apifyRunId,
              started: true,
            });
          } else if (p === "youtube") {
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

            const apifyRunId = await startActorRun(actorId, input, apifyToken, {
              webhooks,
            });

            await setCreatorsApifyRun({
              workspaceId: wid,
              creatorIds: [creatorId],
              apifyActorId: actorId,
              apifyRunId,
            });

            results.push({
              creatorId,
              username: parsed.startUrl,
              platform: "youtube",
              apifyRunId,
              started: true,
            });
          } else {
            throw new Error(
              `platform not supported in manual_register queue: ${p}`,
            );
          }
        } catch (e) {
          const msg = e?.message || String(e) || "failed";
          console.error("processManualCreatorsForPlatform failed", {
            platform: p,
            creatorId,
            username,
            runId: rid,
            e,
          });

          try {
            if (attempt < maxTry) {
              await requeueCreators({
                workspaceId: wid,
                creatorIds: [creatorId],
                errorMessage: msg,
                attempt,
              });
            } else {
              await markCreatorFetchStatus({
                workspaceId: wid,
                creatorId,
                status: "failed",
                error: msg,
                apifyActorId: null,
                apifyRunId: null,
              });
            }
          } catch (statusErr) {
            console.error("failed to update creator status", statusErr);
          }

          errors.push({
            creatorId,
            username,
            message: msg,
            retryable: attempt < maxTry,
          });
        }
      }
    },
  );

  await Promise.all(workers);

  return {
    processed: list.length,
    started: results.length,
    failed: errors.length,
    results,
    errors,
  };
}
