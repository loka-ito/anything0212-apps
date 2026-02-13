"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";
import { CreatorsListTable } from "@/components/CreatorsList/CreatorsListTable";
import { useCreators } from "@/hooks/useCreators";
import { useCreatorSelection } from "@/hooks/useCreatorSelection";
import { useCreatorsStats } from "@/hooks/useCreatorsStats";
import { useCreatorsThumbnails } from "@/hooks/useCreatorsThumbnails";
import { usePaginationCalculations } from "@/hooks/usePaginationCalculations";
import { FilterControls } from "@/components/CreatorsPage/FilterControls";

const EMPTY_ARR = [];

export default function AddCreatorsToListModal({
  open,
  onClose,
  listId,
  listName,
  isOwnerLike,
}) {
  const queryClient = useQueryClient();
  const workspaceId = getStoredWorkspaceId();

  // ✅ align naming with /lists/[id]/page.jsx for invalidate block exactness
  const id = listId;

  const listIdStr = listId != null ? String(listId) : "";
  const listIdNum = useMemo(() => {
    const n = Number(listIdStr);
    if (!Number.isFinite(n) || n <= 0) return null;
    return Math.trunc(n);
  }, [listIdStr]);

  const [error, setError] = useState(null);

  // filters (minimal)
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [labelsSelected, setLabelsSelected] = useState([]);

  // ✅ NEW: server-sort state (pagination cross-page)
  const [sort, setSort] = useState("followers_desc");

  const [page, setPage] = useState(1);
  const pageSize = 50; // fixed in this modal

  // debounce search input (local)
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      setPage(1);
      setSearch(String(searchInput || "").trim());
    }, 250);
    return () => window.clearTimeout(t);
  }, [open, searchInput]);

  // reset on open / listId change
  useEffect(() => {
    if (!open) return;
    setError(null);
    setSearchInput("");
    setSearch("");
    setPlatformFilter("all");
    setLabelsSelected([]);
    setSort("followers_desc"); // ✅ NEW
    setPage(1);
  }, [open, listIdStr]);

  // labels options
  const { data: labelsData, isLoading: isLabelsLoading } = useQuery({
    queryKey: ["creators-labels", workspaceId || "none"],
    enabled: open,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await apiFetch("/api/creators/labels");
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `ラベル一覧の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      return json.data;
    },
  });

  const labelsOptions = useMemo(() => {
    const arr = labelsData?.labels;
    return Array.isArray(arr) ? arr : EMPTY_ARR;
  }, [labelsData]);

  const {
    items,
    total,
    page: currentPage,
    pageSize: currentPageSize,
    isLoading,
    error: creatorsError,
  } = useCreators({
    page,
    pageSize,
    search,
    platform: platformFilter === "all" ? undefined : platformFilter,
    archiveFilter: "active", // modal uses the same default condition as /creators
    sort, // ✅ FIX: use state (not fixed string)
    labels: labelsSelected,
    excludeListId: listIdNum,
  });

  const creatorIds = useMemo(
    () => (Array.isArray(items) ? items.map((c) => c?.id).filter(Boolean) : []),
    [items],
  );

  const {
    selectedSet,
    selectedCount,
    toggleSelect,
    toggleSelectAll,
    clearSelection,
  } = useCreatorSelection({ creatorIds });

  // clear selection when list changes (safety)
  useEffect(() => {
    if (!open) return;
    clearSelection();
  }, [open, listIdStr, clearSelection]);

  // thumbnails / stats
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

  const thumbnailsByCreatorId = useMemo(
    () => thumbnailsData?.items || {},
    [thumbnailsData],
  );
  const statsByCreatorId = useMemo(() => statsData?.items || {}, [statsData]);

  const { effectivePage, totalCount, totalPages, showingFrom, showingTo } =
    usePaginationCalculations({
      currentPage,
      page,
      currentPageSize,
      pageSize,
      total,
    });

  const handlePrevPage = () => {
    if (effectivePage <= 1) return;
    setPage((prev) => (prev > 1 ? prev - 1 : prev));
  };

  const handleNextPage = () => {
    if (effectivePage >= totalPages) return;
    setPage((prev) => prev + 1);
  };

  // ✅ NEW: server-sort handler (CreatorsPageと同じ)
  const handleSortChange = useCallback(
    (nextSort) => {
      setSort(nextSort);
      setPage(1);
    },
    [setSort, setPage],
  );

  const addToListMutation = useMutation({
    mutationFn: async ({ creatorIds: ids }) => {
      if (!listIdNum) throw new Error("リストIDが不正です。");

      const res = await apiFetch(
        `/api/lists/${encodeURIComponent(String(listIdNum))}/creators`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "add", creatorIds: ids }),
        },
      );

      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `追加に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      return json.data;
    },
    onSuccess: async () => {
      // ✅ IMPORTANT: this invalidate block must match /lists/[id]/page.jsx remove success EXACTLY
      await queryClient.invalidateQueries({
        queryKey: ["list-creators", workspaceId || "none"],
        exact: false,
      });

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["list-detail", workspaceId || "none", String(id || "")],
          exact: true,
        }),
        queryClient.invalidateQueries({
          queryKey: ["lists", workspaceId || "none"],
          exact: false,
        }),
      ]);

      clearSelection();
      onClose();
    },
    onError: (e) => {
      console.error(e);
      setError(e?.message || "追加に失敗しました");
    },
  });

  const isBusy = addToListMutation.isPending;

  const title = useMemo(() => {
    const suffix = listName ? `: ${listName}` : "";
    return `クリエイター追加${suffix}`;
  }, [listName]);

  const canAdd = Boolean(
    open &&
      isOwnerLike &&
      !isBusy &&
      listIdNum &&
      selectedCount > 0 &&
      Array.isArray(Array.from(selectedSet)) &&
      Array.from(selectedSet).length > 0,
  );

  const handleClose = useCallback(() => {
    if (isBusy) return;
    onClose();
  }, [isBusy, onClose]);

  const handleAdd = useCallback(async () => {
    if (!isOwnerLike) return;
    if (!listIdNum) return;

    setError(null);

    const ids = Array.from(selectedSet)
      .map((x) => Number(x))
      .filter((n) => Number.isFinite(n) && n > 0);

    const uniqueIds = Array.from(new Set(ids));

    if (!uniqueIds.length) {
      setError("追加するクリエイターを選択してください");
      return;
    }

    try {
      await addToListMutation.mutateAsync({ creatorIds: uniqueIds });
    } catch (e) {
      // onError handles message
      console.error(e);
    }
  }, [addToListMutation, isOwnerLike, listIdNum, selectedSet]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100002] flex items-center justify-center bg-black/35 backdrop-blur-[1px] px-4">
      <div className="flex h-[86vh] w-full max-w-[1200px] flex-col overflow-hidden rounded-2xl border border-[#D2D2D7] bg-white shadow-[0_24px_64px_rgba(15,23,42,0.22)]">
        <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] bg-white/95 px-5 py-4 backdrop-blur supports-[backdrop-filter]:bg-white/85">
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold text-[#1D1D1F]">
              {title}
            </div>
            <div className="mt-0.5 text-xs text-[#6E6E73]">
              すでにこのリストに含まれるクリエイターは表示されません。
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAdd}
              disabled={!canAdd}
              className="h-9 rounded-[10px] bg-[#007AFF] px-3 text-sm font-medium text-white hover:bg-[#006BE6] disabled:bg-[#93C5FD] disabled:cursor-not-allowed"
            >
              {isBusy ? "処理中…" : `このリストに追加（${selectedCount}）`}
            </button>
            <button
              type="button"
              onClick={handleClose}
              disabled={isBusy}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#D2D2D7] bg-white text-[#6E6E73] hover:bg-[#F5F5F7] disabled:opacity-50"
              aria-label="閉じる"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="border-b border-[#E5E7EB] bg-[#FCFCFD] px-5 py-4">
          <FilterControls
            searchInput={searchInput}
            onChangeSearch={(e) => setSearchInput(e.target.value)}
            platformFilter={platformFilter}
            onChangePlatform={(v) => {
              setPlatformFilter(v);
              setPage(1);
            }}
            archiveFilter="active"
            onChangeArchiveFilter={() => {}}
            pageSize={String(pageSize)}
            onChangePageSize={() => {}}
            labelsSelected={labelsSelected}
            labelsOptions={labelsOptions}
            isLabelsLoading={isLabelsLoading}
            onChangeLabelsSelected={(next) => {
              setLabelsSelected(Array.isArray(next) ? next : []);
              setPage(1);
            }}
            // hide controls not needed in modal
            showArchiveFilter={false}
            showListFilter={false}
            showPageSize={false}
          />

          {!isOwnerLike ? (
            <div className="mt-3 text-xs text-[#6E6E73]">
              この操作はオーナーのみ実行できます。
            </div>
          ) : null}

          {error ? (
            <div className="mt-3 rounded-[10px] border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </div>
          ) : null}
        </div>

        <div className="flex-1 min-h-0 overflow-hidden">
          <CreatorsListTable
            items={items}
            onRowClick={() => {}}
            thumbnailsByCreatorId={thumbnailsByCreatorId}
            isThumbnailsLoading={isThumbnailsLoading}
            thumbnailsError={thumbnailsError}
            statsByCreatorId={statsByCreatorId}
            isStatsLoading={isStatsLoading}
            statsError={statsError}
            selectedIds={selectedSet}
            onToggleSelect={toggleSelect}
            onToggleSelectAll={toggleSelectAll}
            highlightedCreatorId={null}
            isLoading={isLoading}
            error={creatorsError}
            totalCount={totalCount}
            showingFrom={showingFrom}
            showingTo={showingTo}
            effectivePage={effectivePage}
            totalPages={totalPages}
            onPrevPage={handlePrevPage}
            onNextPage={handleNextPage}
            enableJudgementColumn={false}
            showAddButton={false}
            // ✅ FIX: make sort server-driven (cross-page)
            sortMode="server"
            sort={sort}
            onSortChange={handleSortChange}
          />
        </div>
      </div>
    </div>
  );
}
