import sql from "@/app/api/utils/sql";
import { validateApifyToken } from "@/app/api/search-influencers/validation";
import {
  getActorRun,
  getDatasetItems,
} from "@/app/api/search-influencers/apify";
import {
  processCreatorsDataset,
  markCreatorsFailed,
  requeueCreators,
} from "@/app/api/creators/queue/apifyDatasetProcessor";

function safeString(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

export async function recoverCreatorsFromApifyRuns({
  workspaceId,
  runId,
  fallbackMinutes = 20,
  maxAttempts = 5,
}) {
  const wid = Number(workspaceId);
  const rid = Number(runId);

  if (!wid || Number.isNaN(wid) || wid <= 0) {
    return { ok: false, error: "workspaceId is required" };
  }
  if (!rid || Number.isNaN(rid) || rid <= 0) {
    return { ok: false, error: "runId is required" };
  }

  const tokenValidation = validateApifyToken();
  if (!tokenValidation.valid) {
    return { ok: false, error: tokenValidation.error || "Apify token missing" };
  }
  const { token: apifyToken } = tokenValidation;

  const stuckRuns = await sql(
    `SELECT DISTINCT c.fetch_apify_run_id AS apify_run_id
     FROM run_creators rc
     INNER JOIN creators c
       ON c.workspace_id = rc.workspace_id
      AND c.id = rc.creator_id
     WHERE rc.run_id = $1
       AND rc.workspace_id = $2
       AND rc.creator_id IS NOT NULL
       AND c.fetch_status = 'fetching'
       AND c.fetch_apify_run_id IS NOT NULL
       AND c.fetch_started_at IS NOT NULL
       AND c.fetch_started_at < (now() - ($3::text || ' minutes')::interval)`,
    [rid, wid, String(fallbackMinutes)]
  );

  if (!stuckRuns.length) {
    return { ok: true, skipped: true, reason: "no_stuck_runs" };
  }

  let runCreatedAt = null;
  try {
    const rows = await sql(
      `SELECT created_at FROM search_runs WHERE id = $1 AND workspace_id = $2 LIMIT 1`,
      [rid, wid]
    );
    runCreatedAt = rows?.[0]?.created_at || null;
  } catch {
    runCreatedAt = null;
  }

  const results = [];

  for (const row of stuckRuns) {
    const apifyRunId = safeString(row?.apify_run_id);
    if (!apifyRunId) continue;

    let runInfo = null;
    try {
      runInfo = await getActorRun(apifyRunId, apifyToken);
    } catch (e) {
      results.push({
        apifyRunId,
        ok: false,
        error: e?.message || String(e) || "getActorRun failed",
      });
      continue;
    }

    const status = safeString(runInfo?.status).toUpperCase();
    if (!status || status === "RUNNING" || status === "READY") {
      results.push({ apifyRunId, ok: true, skipped: true, status });
      continue;
    }

    const creators = await sql(
      `SELECT id, username, platform, fetch_attempts
       FROM creators
       WHERE workspace_id = $1
         AND fetch_apify_run_id = $2
         AND fetch_status = 'fetching'`,
      [wid, apifyRunId]
    );

    const creatorIds = creators.map((c) => Number(c.id)).filter((v) => v > 0);
    if (!creatorIds.length) {
      results.push({ apifyRunId, ok: true, skipped: true, status });
      continue;
    }

    if (status === "FAILED" || status === "ABORTED" || status === "TIMED_OUT") {
      const msg = safeString(runInfo?.statusMessage) || `Apify run ${status}`;
      for (const c of creators) {
        const attempt = Number(c.fetch_attempts || 1);
        if (attempt < maxAttempts) {
          await requeueCreators({
            workspaceId: wid,
            creatorIds: [c.id],
            errorMessage: msg,
            attempt,
          });
        } else {
          await markCreatorsFailed({
            workspaceId: wid,
            creatorIds: [c.id],
            errorMessage: msg,
          });
        }
      }

      results.push({ apifyRunId, ok: true, status, action: "marked" });
      continue;
    }

    if (status !== "SUCCEEDED") {
      results.push({ apifyRunId, ok: true, skipped: true, status });
      continue;
    }

    const datasetId = runInfo?.defaultDatasetId || null;
    if (!datasetId) {
      await markCreatorsFailed({
        workspaceId: wid,
        creatorIds,
        errorMessage: "Dataset ID を取得できませんでした",
      });
      results.push({
        apifyRunId,
        ok: false,
        error: "datasetId missing",
      });
      continue;
    }

    let items = [];
    try {
      const data = await getDatasetItems(datasetId, apifyToken);
      items = Array.isArray(data) ? data : [];
    } catch (e) {
      await markCreatorsFailed({
        workspaceId: wid,
        creatorIds,
        errorMessage: e?.message || "結果の取得に失敗しました",
      });
      results.push({
        apifyRunId,
        ok: false,
        error: e?.message || "dataset fetch failed",
      });
      continue;
    }

    try {
      const processed = await processCreatorsDataset({
        workspaceId: wid,
        runId: rid,
        apifyRunId,
        creators,
        items,
        runCreatedAt,
        maxAttempts,
      });
      if (!processed?.ok) {
        results.push({
          apifyRunId,
          ok: false,
          error: processed?.error || "processing failed",
          summary: {
            processed: processed?.processed ?? null,
            succeeded: processed?.succeeded ?? null,
            failed: processed?.failed ?? null,
          },
        });
      } else {
        results.push({ apifyRunId, ok: true, status: "SUCCEEDED" });
      }
    } catch (e) {
      await markCreatorsFailed({
        workspaceId: wid,
        creatorIds,
        errorMessage: e?.message || "processing failed",
      });
      results.push({
        apifyRunId,
        ok: false,
        error: e?.message || "processing failed",
      });
    }
  }

  return { ok: true, processedRuns: results.length, results };
}