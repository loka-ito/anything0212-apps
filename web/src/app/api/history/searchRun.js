import sql from "@/app/api/utils/sql";

export async function createSearchRun(
  workspaceId,
  type,
  query,
  platform,
  resultsWithUrls,
  creatorsWithUrls,
  createdAt,
) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("createSearchRun: workspaceId is required");
  }

  const p = String(platform || "")
    .toLowerCase()
    .trim();
  if (!p) {
    throw new Error("createSearchRun: platform is required");
  }

  const jobPayload = { platform: p, type, query };

  const rows = await sql(
    `INSERT INTO search_runs (workspace_id, search_type, search_query, results, creators, created_at, status, error_message, job_payload, job_started_at, job_updated_at)
     VALUES ($1, $2, $3, $4, $5, COALESCE($6::timestamptz, now()), 'running', NULL, $7::jsonb, now(), now())
     RETURNING id, created_at`,
    [
      wid,
      type,
      query,
      JSON.stringify(resultsWithUrls),
      JSON.stringify(creatorsWithUrls),
      createdAt || null,
      JSON.stringify(jobPayload),
    ],
  );

  return {
    id: rows[0].id,
    createdAt: rows[0].created_at,
  };
}

export async function updateSearchRunStatus(
  runId,
  workspaceId,
  status,
  errorMessage = null,
) {
  if (!runId) return;

  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    // Avoid updating a run without workspace scoping.
    return;
  }

  try {
    const value = String(status || "").toLowerCase();

    // --- NEW: final status のときは job_completed_at を必ず埋める（"SAVINGのまま"防止）
    const setCompleted = "job_completed_at = COALESCE(job_completed_at, now())";

    if (value === "saved_with_warnings") {
      const message = errorMessage ? String(errorMessage).slice(0, 4000) : null;
      await sql(
        `UPDATE search_runs
         SET status = 'saved_with_warnings',
             error_message = $1,
             job_updated_at = now(),
             ${setCompleted}
         WHERE id = $2 AND workspace_id = $3`,
        [message, runId, wid],
      );
      return;
    }

    if (value === "saved" || value === "succeeded") {
      await sql(
        `UPDATE search_runs
         SET status = 'saved',
             error_message = NULL,
             job_updated_at = now(),
             ${setCompleted}
         WHERE id = $1 AND workspace_id = $2`,
        [runId, wid],
      );
      return;
    }

    if (value === "saving") {
      await sql(
        `UPDATE search_runs
         SET status = 'saving', job_updated_at = now()
         WHERE id = $1 AND workspace_id = $2`,
        [runId, wid],
      );
      return;
    }

    if (value === "running") {
      await sql(
        `UPDATE search_runs
         SET status = 'running', job_updated_at = now()
         WHERE id = $1 AND workspace_id = $2`,
        [runId, wid],
      );
      return;
    }

    if (value === "failed") {
      const message = errorMessage
        ? String(errorMessage).slice(0, 4000)
        : "Unknown error";
      await sql(
        `UPDATE search_runs
         SET status = 'failed',
             error_message = $1,
             job_updated_at = now(),
             ${setCompleted}
         WHERE id = $2 AND workspace_id = $3`,
        [message, runId, wid],
      );
    }
  } catch (statusErr) {
    console.error(`Failed to mark search_run as ${status}`, statusErr);
  }
}
