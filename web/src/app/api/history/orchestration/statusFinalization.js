import sql from "@/app/api/utils/sql";
import { updateSearchRunStatus } from "../searchRun";

export async function finalizeRunStatus({
  runId,
  workspaceId,
  warnings,
  hasCriticalWarnings,
  formatWarningLines,
}) {
  let existingMessage = null;
  try {
    const rows = await sql(
      `SELECT error_message FROM search_runs WHERE id = $1 AND workspace_id = $2 LIMIT 1`,
      [runId, workspaceId],
    );
    existingMessage = rows?.[0]?.error_message
      ? String(rows[0].error_message)
      : null;
  } catch (e) {
    console.error("Failed to load existing search_runs.error_message", e);
  }

  const warningsText = warnings.length ? formatWarningLines() : null;
  const finalStatus =
    warnings.length || existingMessage ? "saved_with_warnings" : "saved";

  let finalMessage = null;
  if (warningsText && existingMessage) {
    finalMessage = `${warningsText}\n${existingMessage}`.slice(0, 4000);
  } else if (warningsText) {
    finalMessage = warningsText;
  } else if (existingMessage) {
    finalMessage = existingMessage.slice(0, 4000);
  }

  if (hasCriticalWarnings) {
    const note =
      "[billing] skipped: critical save warning(s) present. billable_count/credits not finalized.";
    finalMessage = finalMessage ? `${finalMessage}\n${note}` : note;
    finalMessage = finalMessage.slice(0, 4000);
  }

  await updateSearchRunStatus(runId, workspaceId, finalStatus, finalMessage);
}
