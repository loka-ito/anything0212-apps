import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";

export function useCreatorStats(creatorId) {
  const workspaceId = getStoredWorkspaceId();

  const {
    data: statsData,
    isLoading: statsLoading,
    error: statsError,
  } = useQuery({
    queryKey: ["creator-stats-single", workspaceId || "none", creatorId],
    enabled: !!creatorId,
    queryFn: async () => {
      const res = await apiFetch(`/api/creators/stats?ids=${creatorId}`);
      if (!res.ok) {
        throw new Error(
          `統計値の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json();
      if (!json.success) {
        throw new Error(json.error?.message || "統計値の取得に失敗しました");
      }
      return json.data;
    },
    staleTime: 30 * 1000,
  });

  const statRow = statsData?.items?.[String(creatorId)] || null;

  return {
    statsData,
    statsLoading,
    statsError,
    statRow,
    relatedStats: statRow?.related || null,
    recentStats: statRow?.recent || null,
    latest12Stats: statRow?.latest12 || null,
    relatedPostCount: Number(statRow?.related?.postCount || 0),
    recentPostCount: Number(statRow?.recent?.postCount || 0),
    latest12Count: Number(statRow?.latest12?.postCount || 0),
  };
}
