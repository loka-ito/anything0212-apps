import sql from "@/app/api/utils/sql";

export async function checkRecentDuplicate(workspaceId, type, query) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    return { isDuplicate: false };
  }

  const recent = await sql(
    `SELECT id, created_at
     FROM search_runs
     WHERE workspace_id = $1
       AND search_type = $2
       AND search_query = $3
       AND created_at > now() - interval '15 seconds'
     ORDER BY created_at DESC
     LIMIT 1`,
    [wid, type, query],
  );

  if (recent.length > 0) {
    return {
      isDuplicate: true,
      run: {
        id: recent[0].id,
        createdAt: recent[0].created_at,
      },
    };
  }

  return { isDuplicate: false };
}
