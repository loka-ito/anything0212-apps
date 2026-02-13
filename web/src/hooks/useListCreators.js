import { useMemo } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";

const EMPTY_ITEMS = [];

// lists専用: GET /api/lists/:id/creators
// query: page, pageSize, search, status, sort
export function useListCreators(options = {}) {
  const {
    listId,
    page = 1,
    pageSize = 50,
    search = "",
    sort = "followers_desc",
    statusFilter = "all",

    // forward-compatible: not always supported by server yet
    platformFilter = "all",
    archiveFilter = null,
  } = options || {};

  const workspaceId = getStoredWorkspaceId();
  const listIdStr = listId != null ? String(listId) : "";

  const normalizedStatus = String(statusFilter || "all")
    .trim()
    .toLowerCase();
  const normalizedSearch = typeof search === "string" ? search.trim() : "";

  // ✅ allow sort=null => omit sort param (server default)
  const normalizedSort =
    sort === null ? "" : String(sort || "followers_desc").trim();

  const normalizedPlatform = String(platformFilter || "all")
    .trim()
    .toLowerCase();
  const normalizedArchive = archiveFilter ? String(archiveFilter).trim() : "";

  const queryKeyObject = useMemo(
    () => ({
      listId: listIdStr || "none",
      page,
      pageSize,
      search: normalizedSearch,
      sort: normalizedSort || "(default)",
      statusFilter: normalizedStatus,
      platformFilter: normalizedPlatform,
      archiveFilter: normalizedArchive || "none",
    }),
    [
      listIdStr,
      page,
      pageSize,
      normalizedSearch,
      normalizedSort,
      normalizedStatus,
      normalizedPlatform,
      normalizedArchive,
    ],
  );

  const queryKey = useMemo(
    () => ["list-creators", workspaceId || "none", queryKeyObject],
    [workspaceId, queryKeyObject],
  );

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey,
    enabled: !!listIdStr,
    refetchOnWindowFocus: false,
    retry: 1,

    // ✅ ここがUX改善の本体（一覧DOMを消さない＝横スクロール位置が維持される）
    placeholderData: keepPreviousData,

    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));

      if (normalizedStatus && normalizedStatus !== "all") {
        params.set("status", normalizedStatus);
      }
      if (normalizedSearch) {
        params.set("search", normalizedSearch);
      }
      if (normalizedSort) {
        params.set("sort", normalizedSort);
      }

      // forward-compatible params (server may ignore)
      if (normalizedPlatform && normalizedPlatform !== "all") {
        params.set("platform", normalizedPlatform);
      }
      if (normalizedArchive) {
        params.set("archived", normalizedArchive);
      }

      const res = await apiFetch(
        `/api/lists/${encodeURIComponent(
          listIdStr,
        )}/creators?${params.toString()}`,
      );
      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `クリエイター一覧の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      return json.data;
    },
  });

  const items = data?.items ?? EMPTY_ITEMS;

  const total =
    typeof data?.total === "number" ? data.total : Number(data?.total || 0);

  const currentPage = typeof data?.page === "number" ? data.page : page;
  const currentPageSize =
    typeof data?.pageSize === "number" ? data.pageSize : pageSize;

  return {
    items,
    total,
    page: currentPage,
    pageSize: currentPageSize,
    isLoading,
    isFetching, // ✅ 追加（必要ならUIで「通信中」表示に使える）
    error,
    refetch,
  };
}
