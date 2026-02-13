import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";

export function useContentsData({ page, pageSize, runId, platform, sort }) {
  const workspaceId = getStoredWorkspaceId();

  // normalize for stable caching + stable query params
  const runIdKey = runId != null ? String(runId).trim() : "all";
  const platformKey =
    platform != null ? String(platform).trim().toLowerCase() : "all";
  const sortKey =
    sort != null ? String(sort).trim().toLowerCase() : "date_desc";

  return useQuery({
    queryKey: [
      "contents",
      workspaceId || "none",
      { page, pageSize, sort: sortKey, platform: platformKey, runId: runIdKey },
    ],
    queryFn: async () => {
      const qs = new URLSearchParams();
      qs.set("page", String(page));
      qs.set("pageSize", String(pageSize));
      qs.set("sort", sortKey);

      // optional filters. If the server ignores them, UI still works (results just won't change).
      if (platformKey !== "all") {
        qs.set("platform", platformKey);
      }
      if (runIdKey !== "all") {
        qs.set("runId", runIdKey);
      }

      const res = await apiFetch(`/api/contents?${qs.toString()}`);
      if (!res.ok) {
        throw new Error(
          `コンテンツの取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json();
      if (!json.success) {
        throw new Error(
          json?.error?.message || "コンテンツの取得に失敗しました",
        );
      }
      return json.data;
    },
    keepPreviousData: true,
  });
}
