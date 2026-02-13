import { formatDbError, safeJsonForLog } from "./errorFormatters";

export function createWarningManager() {
  const warnings = [];

  const pushWarn = (phase, error, context = null) => {
    warnings.push({
      phase,
      error: formatDbError(error),
      context: context && typeof context === "object" ? context : null,
      at: new Date().toISOString(),
    });
  };

  const formatWarningLines = () => {
    const lines = [];
    lines.push(`saved_with_warnings: ${warnings.length} warning(s)`);

    for (const w of warnings) {
      const err = w?.error || {};
      const parts = [];
      parts.push(`[phase=${w.phase}]`);
      if (err.code) parts.push(`code=${err.code}`);
      if (err.constraint) parts.push(`constraint=${err.constraint}`);
      parts.push(err.message || "(no message)");
      lines.push(parts.join(" "));

      if (w.context) {
        lines.push(`  context=${safeJsonForLog(w.context, 800)}`);
      }
      if (err.detail) {
        lines.push(`  detail=${String(err.detail).slice(0, 800)}`);
      }
    }

    return lines.join("\n").slice(0, 4000);
  };

  const hasCriticalWarnings = () => {
    const criticalWarningPhases = new Set([
      "creators_upsert_failed",
      "posts_upsert_failed",
      "run_creators_insert_failed",
    ]);
    return warnings.some((w) => criticalWarningPhases.has(w?.phase));
  };

  return {
    warnings,
    pushWarn,
    formatWarningLines,
    hasCriticalWarnings,
  };
}
