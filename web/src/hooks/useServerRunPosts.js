import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";

export default function useServerRunPosts(runId) {
  const workspaceId = getStoredWorkspaceId();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sort, setSort] = useState("date_desc");
  const [filters, setFilters] = useState({
    username: "",
    caption: "",
    dateFrom: "",
    dateTo: "",
    likesMin: "",
    likesMax: "",
    commentsMin: "",
    commentsMax: "",
    hashtags: "",
    sponsored: "all",
  });

  const queryString = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set("page", String(page));
    sp.set("pageSize", String(pageSize));
    sp.set("sort", sort);
    Object.entries(filters).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        sp.set(k, String(v));
      }
    });
    return sp.toString();
  }, [page, pageSize, sort, filters]);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: [
      "run-posts",
      workspaceId || "none",
      runId,
      { page, pageSize, sort, filters },
    ],
    queryFn: async () => {
      const res = await apiFetch(`/api/history/${runId}/posts?${queryString}`);
      if (!res.ok) {
        throw new Error(
          `投稿の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      return res.json();
    },
    enabled: !!runId,
    keepPreviousData: true,
  });

  const total = data?.total || 0;
  const items = data?.items || [];
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const reset = () => {
    setPage(1);
    setSort("date_desc");
    setFilters({
      username: "",
      caption: "",
      dateFrom: "",
      dateTo: "",
      likesMin: "",
      likesMax: "",
      commentsMin: "",
      commentsMax: "",
      hashtags: "",
      sponsored: "all",
    });
  };

  return {
    items,
    total,
    page,
    pageCount,
    pageSize,
    sort,
    filters,
    isLoading,
    isFetching,
    error,
    setPage,
    setPageSize,
    setSort,
    setFilters,
    refetch,
    reset,
  };
}
