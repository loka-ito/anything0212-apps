import { useState, useEffect } from "react";

export function usePendingRunId() {
  const [pendingRunId, setPendingRunId] = useState(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      const qRunId = url.searchParams.get("runId");
      if (qRunId) {
        setPendingRunId(qRunId);
        return;
      }
      const raw = window.localStorage.getItem("influencerSearch.persisted");
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const lsRunId = parsed?.runId;
      if (lsRunId) setPendingRunId(String(lsRunId));
    } catch (e) {
      console.error("Failed to read pending runId", e);
    }
  }, []);

  return { pendingRunId, setPendingRunId };
}
