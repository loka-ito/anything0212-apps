import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";

export function useRunStatus(pendingRunId) {
  const workspaceId = getStoredWorkspaceId();

  return useQuery({
    queryKey: [
      "search-run-status",
      workspaceId || "none",
      { runId: pendingRunId },
    ],
    enabled: !!pendingRunId,
    queryFn: async () => {
      const res = await apiFetch(
        `/api/search-influencers/${pendingRunId}/status`,
      );
      if (!res.ok) {
        throw new Error(
          `run status の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json();
      if (!json?.success) {
        throw new Error(
          json?.historyError ||
            json?.error?.message ||
            "run status の取得に失敗しました",
        );
      }
      return json;
    },
    refetchInterval: (data) => {
      const status = data?.status;
      if (status === "queued" || status === "running" || status === "saving")
        return 2000;
      return false;
    },
  });
}
