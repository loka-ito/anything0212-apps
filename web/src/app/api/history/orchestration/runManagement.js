import sql from "@/app/api/utils/sql";
import { createSearchRun } from "../searchRun";

export async function ensureSearchRun({
  runId,
  workspaceId,
  type,
  query,
  platform,
  resultsWithUrls,
  creatorsWithUrls,
  createdAt,
}) {
  let resolvedRunId = runId;

  if (!resolvedRunId) {
    const run = await createSearchRun(
      workspaceId,
      type,
      query,
      platform,
      resultsWithUrls,
      creatorsWithUrls,
      createdAt,
    );
    resolvedRunId = run.id;
  } else {
    await sql(
      `UPDATE search_runs
       SET search_type = $1,
           search_query = $2,
           results = $3::jsonb,
           creators = $4::jsonb,
           status = 'saving',
           job_updated_at = now()
       WHERE id = $5 AND workspace_id = $6`,
      [
        type,
        query,
        JSON.stringify(resultsWithUrls),
        JSON.stringify(creatorsWithUrls),
        resolvedRunId,
        workspaceId,
      ],
    );
  }

  return resolvedRunId;
}

export async function markRunAsSaving(runId, workspaceId) {
  try {
    await sql(
      `UPDATE search_runs
       SET status = 'saving', job_updated_at = now()
       WHERE id = $1 AND workspace_id = $2`,
      [runId, workspaceId],
    );
  } catch (e) {
    console.error("Failed to mark run as saving", e);
    throw e;
  }
}
