import sql from "@/app/api/utils/sql";

export async function mergeCreatorReferences({
  workspaceId,
  fromCreatorId,
  toCreatorId,
}) {
  if (fromCreatorId === toCreatorId) return;

  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("mergeCreatorReferences: workspaceId is required");
  }

  // list_creators
  await sql(
    `INSERT INTO list_creators (list_id, creator_id, workspace_id, status, note, created_at, updated_at, last_updated_via, last_updated_ip)
     SELECT list_id, $2, $3, status, note, created_at, updated_at, last_updated_via, last_updated_ip
     FROM list_creators
     WHERE workspace_id = $3 AND creator_id = $1
     ON CONFLICT (list_id, creator_id)
     DO UPDATE SET updated_at = EXCLUDED.updated_at, workspace_id = EXCLUDED.workspace_id`,
    [fromCreatorId, toCreatorId, wid],
  );
  await sql(
    `DELETE FROM list_creators WHERE workspace_id = $2 AND creator_id = $1`,
    [fromCreatorId, wid],
  );

  // run_posts / run_creators / search_runs
  await sql(
    `UPDATE run_posts SET creator_id = $2 WHERE workspace_id = $3 AND creator_id = $1`,
    [fromCreatorId, toCreatorId, wid],
  );
  await sql(
    `UPDATE run_creators SET creator_id = $2 WHERE workspace_id = $3 AND creator_id = $1`,
    [fromCreatorId, toCreatorId, wid],
  );
  await sql(
    `UPDATE search_runs SET creator_id = $2 WHERE workspace_id = $3 AND creator_id = $1`,
    [fromCreatorId, toCreatorId, wid],
  );
}
