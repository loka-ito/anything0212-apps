import sql from "@/app/api/utils/sql";

function normalizePlatform(platform) {
  const p = String(platform || "")
    .trim()
    .toLowerCase();
  return p || null;
}

export async function ensureSourceForRun({
  runId,
  workspaceId,
  platform,
  searchType,
  searchQuery,
}) {
  const rid = Number(runId);
  if (!rid || Number.isNaN(rid)) return null;

  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) return null;

  const p = normalizePlatform(platform);
  const t = String(searchType || "").trim();
  const q = String(searchQuery || "").trim();
  if (!p || !t || !q) return null;

  // 1) Create or reuse a sources row
  const sourceRows = await sql(
    `INSERT INTO sources (workspace_id, platform, search_type, search_query, created_at, updated_at)
     VALUES ($1, $2, $3, $4, now(), now())
     ON CONFLICT (workspace_id, platform, search_type, search_query)
     DO UPDATE SET updated_at = now()
     RETURNING id`,
    [wid, p, t, q],
  );

  const sourceId = sourceRows?.[0]?.id || null;
  if (!sourceId) return null;

  // 2) Attach to the run only if it is currently NULL (avoid overwriting existing linkage)
  await sql(
    `UPDATE search_runs
     SET source_id = $1,
         job_updated_at = now()
     WHERE id = $2 AND workspace_id = $3 AND source_id IS NULL`,
    [sourceId, rid, wid],
  );

  return sourceId;
}
