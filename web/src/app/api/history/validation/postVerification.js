import sql from "@/app/api/utils/sql";
import { updateSearchRunStatus } from "../searchRun";

export async function verifyPostsIngested({
  runId,
  workspaceId,
  upsertPostsErrorHint,
  currentPhase,
}) {
  const [csCountRows, runPostsCountRows] = await sql.transaction((txn) => [
    txn`
      SELECT COUNT(*)::bigint AS cnt
      FROM content_sources cs
      JOIN run_posts rp ON rp.id = cs.content_id
      WHERE cs.source_id = ${runId} AND cs.workspace_id = ${workspaceId}
        AND rp.deleted_at IS NULL AND rp.workspace_id = ${workspaceId}
    `,
    txn`
      SELECT COUNT(*)::bigint AS cnt
      FROM run_posts
      WHERE run_id = ${runId} AND deleted_at IS NULL AND workspace_id = ${workspaceId}
    `,
  ]);

  const csCnt = Number(csCountRows?.[0]?.cnt || 0);
  const runPostsCnt = Number(runPostsCountRows?.[0]?.cnt || 0);

  if (!Number.isFinite(csCnt) || csCnt <= 0) {
    const hint = upsertPostsErrorHint
      ? ` upsertRunPostsError=${String(upsertPostsErrorHint).slice(0, 120)}`
      : "";

    const message = `ingest結果が0件でした（content_sources=${csCnt}, run_posts_for_run=${runPostsCnt}）${hint}[phase=${currentPhase}]`;
    await updateSearchRunStatus(runId, workspaceId, "failed", message);

    try {
      await sql(
        `UPDATE search_runs
         SET job_completed_at = now(),
             job_updated_at = now()
         WHERE id = $1 AND workspace_id = $2`,
        [runId, workspaceId],
      );
    } catch (tsErr) {
      console.error("Failed to update job timestamps on verify failure", tsErr);
    }

    throw new Error(message);
  }
}
