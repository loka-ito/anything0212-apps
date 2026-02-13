import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";

export function useCreatorsThumbnails(options = {}) {
  const { ids = [] } = options || {};
  const workspaceId = getStoredWorkspaceId();

  const stableIds = useMemo(() => {
    const unique = Array.from(new Set((ids || []).filter(Boolean)));
    unique.sort((a, b) => Number(a) - Number(b));
    return unique;
  }, [ids]);

  const idsParam = stableIds.join(",");

  return useQuery({
    queryKey: ["creator-thumbnails", workspaceId || "none", idsParam],
    enabled: stableIds.length > 0,
    queryFn: async () => {
      const res = await apiFetch(`/api/creators/thumbnails?ids=${idsParam}`);
      if (!res.ok) {
        throw new Error(
          `When fetching /api/creators/thumbnails, the response was [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json();
      if (!json.success) {
        throw new Error(
          json.error?.message || "サムネイルの取得に失敗しました",
        );
      }
      return json.data;
    },
    staleTime: 30 * 1000,
  });
}
