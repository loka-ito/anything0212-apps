import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";

export function useFetchProgress({ isOwnerLike }) {
  const workspaceId = getStoredWorkspaceId();

  const { data: fetchProgressData } = useQuery({
    queryKey: ["creator-fetch-progress", workspaceId || "none"],
    enabled: !!isOwnerLike,
    queryFn: async () => {
      const res = await apiFetch("/api/creators/fetch-progress");
      if (!res.ok) {
        throw new Error(
          `進捗の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json();
      if (!json?.success) {
        throw new Error(json?.error?.message || "進捗の取得に失敗しました");
      }
      return json.data;
    },
    refetchInterval: 5000,
  });

  const queuedCount = Number(fetchProgressData?.queued || 0);
  const fetchingCount = Number(fetchProgressData?.fetching || 0);
  const failedCount = Number(fetchProgressData?.failed || 0);
  const successCount = Number(fetchProgressData?.success || 0);
  const totalTracked = queuedCount + fetchingCount + failedCount + successCount;
  const inFlightCount = queuedCount + fetchingCount;
  const inFlightPct = totalTracked
    ? Math.min(100, Math.round((inFlightCount / totalTracked) * 100))
    : 0;

  const canShowProgress = isOwnerLike && totalTracked > 0;

  return {
    queuedCount,
    fetchingCount,
    failedCount,
    successCount,
    totalTracked,
    inFlightCount,
    inFlightPct,
    canShowProgress,
  };
}
