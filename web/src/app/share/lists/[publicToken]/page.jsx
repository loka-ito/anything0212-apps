"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
import { CreatorsListTable } from "@/components/CreatorsList/CreatorsListTable";
import { useCreatorsThumbnails } from "@/hooks/useCreatorsThumbnails";
import { useCreatorsStats } from "@/hooks/useCreatorsStats";
import { usePaginationCalculations } from "@/hooks/usePaginationCalculations";
import { CreatorDrawer } from "@/components/CreatorDrawer/CreatorDrawer";
import { HeaderBar } from "@/components/HeaderBar";
import { Users } from "lucide-react";

const EMPTY_ITEMS = [];
const EMPTY_MAP = {};
const EMPTY_SET = new Set();

const STATUS_LABELS = {
  all: "すべて",
  unreviewed: "未判定",
  ok: "OK",
  ng: "NG",
  hold: "保留",
};

export default function PublicListSharePage(props) {
  const publicToken = props?.params?.publicToken || "";

  const queryClient = useQueryClient();

  const [toast, setToast] = useState(null);
  const showToast = useCallback((message) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2600);
  }, []);

  // filters + paging + server sort
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sort, setSort] = useState(null); // string | null (server default)

  // debounce search input
  useEffect(() => {
    const t = window.setTimeout(() => {
      setPage(1);
      setSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  // reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [statusFilter, pageSize]);

  const queryKeyObject = useMemo(
    () => ({
      token: publicToken || "none",
      page,
      pageSize,
      statusFilter,
      search,
      sort: sort || "(default)",
    }),
    [publicToken, page, pageSize, statusFilter, search, sort],
  );

  const {
    data: listData,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["public-list-share", queryKeyObject],
    enabled: !!publicToken,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    retry: 1,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));

      const normalizedStatus = String(statusFilter || "all")
        .trim()
        .toLowerCase();
      if (normalizedStatus && normalizedStatus !== "all") {
        params.set("status", normalizedStatus);
      }

      const normalizedSearch = typeof search === "string" ? search.trim() : "";
      if (normalizedSearch) {
        params.set("search", normalizedSearch);
      }

      const normalizedSort =
        sort === null
          ? ""
          : String(sort || "")
              .trim()
              .toLowerCase();
      if (normalizedSort) {
        params.set("sort", normalizedSort);
      }

      const res = await apiFetch(
        `/api/share/lists/${encodeURIComponent(
          publicToken,
        )}?${params.toString()}`,
      );
      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `リストの取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      return json.data;
    },
  });

  const list = listData?.list || null;
  const stats = listData?.stats || null;

  const serverItemsRaw = listData?.items;
  const serverItems = useMemo(() => {
    return Array.isArray(serverItemsRaw) ? serverItemsRaw : EMPTY_ITEMS;
  }, [serverItemsRaw]);

  const total =
    typeof listData?.total === "number"
      ? listData.total
      : Number(listData?.total || 0);

  const currentPage = typeof listData?.page === "number" ? listData.page : page;
  const currentPageSize =
    typeof listData?.pageSize === "number" ? listData.pageSize : pageSize;

  const { effectivePage, totalCount, totalPages, showingFrom, showingTo } =
    usePaginationCalculations({
      currentPage,
      page,
      currentPageSize,
      pageSize,
      total,
    });

  const creatorIds = useMemo(
    () => serverItems.map((c) => c?.id).filter(Boolean),
    [serverItems],
  );

  // ✅ reuse existing list-detail table dependencies
  const {
    data: thumbnailsData,
    isLoading: isThumbnailsLoading,
    error: thumbnailsError,
  } = useCreatorsThumbnails({ ids: creatorIds });

  const {
    data: statsData,
    isLoading: isStatsLoading,
    error: statsError,
  } = useCreatorsStats({ ids: creatorIds });

  const thumbnailsByCreatorId = useMemo(() => {
    const m = thumbnailsData?.items;
    return m && typeof m === "object" ? m : EMPTY_MAP;
  }, [thumbnailsData]);

  const statsByCreatorId = useMemo(() => {
    const m = statsData?.items;
    return m && typeof m === "object" ? m : EMPTY_MAP;
  }, [statsData]);

  // ✅ optimistic overlay for judgement status
  const [optimisticUpdates, setOptimisticUpdates] = useState({});
  const optimisticRef = useRef({});
  useEffect(() => {
    optimisticRef.current = optimisticUpdates || {};
  }, [optimisticUpdates]);

  // reset overlay when list token changes
  useEffect(() => {
    setOptimisticUpdates({});
    setPage(1);
    setSort(null);
    setStatusFilter("all");
    setSearchInput("");
    setSearch("");
  }, [publicToken]);

  const displayItems = useMemo(() => {
    const overlay = optimisticUpdates || {};
    const keys = Object.keys(overlay);
    if (!serverItems.length || keys.length === 0) return serverItems;

    return serverItems.map((row) => {
      const cid = row?.id != null ? String(row.id) : "";
      if (!cid) return row;
      const next = overlay[cid];
      if (!next) return row;
      return {
        ...row,
        judgementStatus: next,
        status: next,
      };
    });
  }, [serverItems, optimisticUpdates]);

  const [selectedCreator, setSelectedCreator] = useState(null);

  const updateStatusMutation = useMutation({
    mutationFn: async ({ creatorId, status }) => {
      const res = await apiFetch(
        `/api/share/lists/${encodeURIComponent(
          publicToken,
        )}/creators/${encodeURIComponent(String(creatorId))}/status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        },
      );

      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `ステータス更新に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      return json.data;
    },
    onMutate: async ({ creatorId, status }) => {
      const cid = String(creatorId || "");
      if (!cid) return { cid: null, prev: null };

      const prev = optimisticRef.current?.[cid] || null;
      setOptimisticUpdates((p) => ({ ...(p || {}), [cid]: status }));

      // ✅ keep drawer in sync
      setSelectedCreator((prevCreator) => {
        if (!prevCreator) return prevCreator;
        const pid = prevCreator?.id != null ? String(prevCreator.id) : "";
        if (!pid || pid !== cid) return prevCreator;
        return { ...prevCreator, judgementStatus: status, status };
      });

      return { cid, prev };
    },
    onError: (e, _vars, ctx) => {
      console.error(e);
      const cid = ctx?.cid;
      if (cid) {
        setOptimisticUpdates((p) => {
          const next = { ...(p || {}) };
          if (ctx?.prev) {
            next[cid] = ctx.prev;
          } else {
            delete next[cid];
          }
          return next;
        });

        // rollback drawer
        setSelectedCreator((prevCreator) => {
          if (!prevCreator) return prevCreator;
          const pid = prevCreator?.id != null ? String(prevCreator.id) : "";
          if (!pid || pid !== cid) return prevCreator;
          if (ctx?.prev) {
            return {
              ...prevCreator,
              judgementStatus: ctx.prev,
              status: ctx.prev,
            };
          }
          return prevCreator;
        });
      }
      showToast(e?.message || "ステータス更新に失敗しました");
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["public-list-share"],
        exact: false,
      });
    },
  });

  const handleChangeJudgement = useCallback(
    async (creatorId, nextStatus) => {
      if (!publicToken) return;

      const cid = String(creatorId || "").trim();
      const status = String(nextStatus || "")
        .trim()
        .toLowerCase();

      if (!cid || !status) return;

      try {
        await updateStatusMutation.mutateAsync({ creatorId: cid, status });
      } catch (_e) {
        // onError handles toast
      }
    },
    [publicToken, updateStatusMutation],
  );

  const handlePrevPage = () => {
    if (effectivePage <= 1) return;
    setPage((prev) => (prev > 1 ? prev - 1 : prev));
  };

  const handleNextPage = () => {
    if (effectivePage >= totalPages) return;
    setPage((prev) => prev + 1);
  };

  const handleSortChange = useCallback((nextSort) => {
    setSort(nextSort);
    setPage(1);
  }, []);

  const updatedAtLabel = list?.updatedAt
    ? new Date(list.updatedAt).toLocaleString("ja-JP")
    : "";

  const breadcrumbs = useMemo(() => {
    return [
      { label: "共有リスト" },
      { label: list?.name ? list.name : "詳細" },
    ];
  }, [list?.name]);

  const panelClassName =
    "rounded-[12px] border border-[#D2D2D7] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)]";
  const statusButtonBase =
    "h-8 px-3 rounded-[10px] border text-sm font-medium whitespace-nowrap inline-flex items-center justify-center";
  const pageSizeControlClass =
    "h-8 rounded-[10px] border border-[#D2D2D7] bg-white text-[#6E6E73] text-sm px-2 inline-flex items-center gap-2";
  const gutterClassName = "w-4 sm:w-6 lg:w-10 flex-shrink-0 bg-[#F5F5F7]";

  return (
    <>
      <HeaderBar
        breadcrumbs={breadcrumbs}
        className="bg-[#F5F5F7] z-[70] border-l-0"
      />

      {/* Toast */}
      {toast ? (
        <div className="fixed top-4 right-4 z-[120] rounded-[10px] bg-[#1D1D1F] px-3 py-2 text-xs text-white shadow-[0_8px_24px_rgba(15,23,42,0.20)]">
          {toast}
        </div>
      ) : null}

      <div className="w-full max-w-none h-[calc(100vh-var(--header-height))] min-h-0 flex flex-col overflow-hidden bg-[#F5F5F7] relative">
        <div className="flex-shrink-0 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85 border-b border-[#E5E7EB] relative z-[80]">
          <div className="px-4 sm:px-6 lg:px-10 py-4">
            {isLoading ? (
              <div className="text-sm text-[#6B7280]">
                リストを読み込み中...
              </div>
            ) : error ? (
              <div className="text-sm text-[#B42318] bg-[#FEF3F2] border border-[#FECACA] rounded-[10px] px-3 py-2">
                {(error && error.message) || "リストの取得に失敗しました"}
              </div>
            ) : !list ? (
              <div className="text-sm text-[#6B7280]">
                リストが見つかりませんでした。
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className={`${panelClassName} p-4 flex flex-col gap-3`}>
                  <div className="flex items-start gap-2.5">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#D2D2D7] bg-[#F5F5F7] text-[#6E6E73] shrink-0">
                      <Users className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-semibold text-[#1D1D1F] truncate">
                        {list.name}
                      </div>
                      {list.description ? (
                        <div className="mt-0.5 text-sm text-[#6E6E73] whitespace-pre-wrap break-words">
                          {list.description}
                        </div>
                      ) : null}
                    </div>
                    {updatedAtLabel ? (
                      <div className="text-xs text-[#6E6E73] whitespace-nowrap">
                        最終更新: {updatedAtLabel}
                      </div>
                    ) : null}
                  </div>

                  {stats ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="rounded-[10px] border border-[#D2D2D7] bg-[#FCFCFD] px-3 py-2">
                        <div className="text-sm font-semibold text-[#1D1D1F]">
                          {stats.totalCreators || 0}
                        </div>
                        <div className="text-[11px] text-[#6E6E73]">
                          クリエイター数
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[#D2D2D7] bg-[#FCFCFD] px-3 py-2">
                        <div className="text-sm font-semibold text-[#16A34A]">
                          {stats.okCount || 0}
                        </div>
                        <div className="text-[11px] text-[#6E6E73]">OK</div>
                      </div>
                      <div className="rounded-[10px] border border-[#D2D2D7] bg-[#FCFCFD] px-3 py-2">
                        <div className="text-sm font-semibold text-[#DC2626]">
                          {stats.ngCount || 0}
                        </div>
                        <div className="text-[11px] text-[#6E6E73]">NG</div>
                      </div>
                      <div className="rounded-[10px] border border-[#D2D2D7] bg-[#FCFCFD] px-3 py-2">
                        <div className="text-sm font-semibold text-[#6E6E73]">
                          {stats.unreviewedCount || 0}
                        </div>
                        <div className="text-[11px] text-[#6E6E73]">未判定</div>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className={`${panelClassName} p-3`}>
                  <div className="w-full flex flex-col gap-3 md:flex-row md:flex-nowrap md:items-center md:justify-between md:gap-x-4">
                    <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-2">
                      <input
                        type="text"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="@username / 名前 / Bio で検索"
                        className="h-8 w-full sm:w-[320px] border border-[#D2D2D7] rounded-[10px] px-3 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#BFDBFE] focus:border-[#93C5FD]"
                      />

                      <div className={pageSizeControlClass}>
                        <span>表示件数</span>
                        <select
                          value={pageSize}
                          onChange={(e) => setPageSize(Number(e.target.value))}
                          className="h-6 min-w-[58px] bg-transparent text-[#6E6E73] focus:outline-none"
                          title="表示件数"
                        >
                          <option value={50}>50</option>
                          <option value={100}>100</option>
                          <option value={200}>200</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap justify-end">
                      {(Object.keys(STATUS_LABELS) || []).map((key) => {
                        const active = statusFilter === key;
                        const cls = active
                          ? "border-[#93C5FD] text-[#1D1D1F] bg-[#F0F7FF]"
                          : "border-[#D2D2D7] text-[#6E6E73] bg-white hover:bg-[#F5F5F7]";
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setStatusFilter(key)}
                            className={`${statusButtonBase} ${cls}`}
                          >
                            {STATUS_LABELS[key]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden bg-[#F5F5F7] flex pt-3 pb-4">
          <div className={gutterClassName} aria-hidden="true" />

          <div className="flex-1 min-h-0 overflow-hidden bg-[#F5F5F7]">
            <CreatorsListTable
              items={displayItems}
              onRowClick={(row) => {
                setSelectedCreator(row);
              }}
              thumbnailsByCreatorId={thumbnailsByCreatorId}
              isThumbnailsLoading={isThumbnailsLoading}
              thumbnailsError={thumbnailsError}
              statsByCreatorId={statsByCreatorId}
              isStatsLoading={isStatsLoading}
              statsError={statsError}
              selectedIds={EMPTY_SET}
              onToggleSelect={() => {}}
              onToggleSelectAll={() => {}}
              highlightedCreatorId={null}
              isLoading={isLoading}
              error={error}
              totalCount={totalCount}
              showingFrom={showingFrom}
              showingTo={showingTo}
              effectivePage={effectivePage}
              totalPages={totalPages}
              onPrevPage={handlePrevPage}
              onNextPage={handleNextPage}
              enableJudgementColumn={true}
              showAddButton={false}
              onChangeJudgement={handleChangeJudgement}
              getJudgementValue={(row) => row?.judgementStatus || row?.status}
              sortMode="server"
              sort={sort}
              onSortChange={handleSortChange}
            />
          </div>

          <div className={gutterClassName} aria-hidden="true" />
        </div>
      </div>

      <CreatorDrawer
        creator={selectedCreator}
        onClose={() => setSelectedCreator(null)}
        isOwnerLike={false}
        activeTab="default"
        onChangeTab={() => {}}
        enableJudgementControls={true}
        judgementValue={
          selectedCreator?.judgementStatus || selectedCreator?.status
        }
        onChangeJudgement={handleChangeJudgement}
        mode="shared"
        publicToken={publicToken}
      />
    </>
  );
}
