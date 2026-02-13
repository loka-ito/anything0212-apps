"use client";

import { useMemo, useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CreatorDrawer } from "@/components/CreatorDrawer/CreatorDrawer";
import { useLeftPaneBlocker } from "@/components/AppShell";
import { useCreators } from "@/hooks/useCreators";
import { CreatorsListTable } from "@/components/CreatorsList/CreatorsListTable";
import { useCreatorsThumbnails } from "@/hooks/useCreatorsThumbnails";
import { useCreatorsStats } from "@/hooks/useCreatorsStats";
import AddToListModal from "@/components/Lists/AddToListModal";
import BulkActionModal from "@/components/BulkActionModal";
import { useCreatorsPageState } from "@/hooks/useCreatorsPageState";
import { useUrlSync } from "@/hooks/useUrlSync";
import { useSearchDebounce } from "@/hooks/useSearchDebounce";
import { useCreatorSelection } from "@/hooks/useCreatorSelection";
import { useBulkOperations } from "@/hooks/useBulkOperations";
import { useManualCreatorAdd } from "@/hooks/useManualCreatorAdd";
import { usePaginationCalculations } from "@/hooks/usePaginationCalculations";
import { handleCreatorsCsvExport } from "@/utils/csvExportHelpers";
import { CreatorsHeaderControls } from "@/components/CreatorsPage/CreatorsHeaderControls";
import { AddCreatorModal } from "@/components/CreatorsPage/AddCreatorModal";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";
import { HeaderBar } from "@/components/HeaderBar";
import {
  normalizeLabelsFromCsvParam,
  normalizePositiveIntOrNull,
} from "@/utils/normalizeLabelsParam";
import { usePathname, useRouter, useSearchParams } from "@/utils/navigation";

const NUMERIC_RANGE_FILTERS = [
  {
    key: "followersCount",
    minParam: "followersCountMin",
    maxParam: "followersCountMax",
  },
  {
    key: "followsCount",
    minParam: "followsCountMin",
    maxParam: "followsCountMax",
  },
  { key: "ffRatio", minParam: "ffRatioMin", maxParam: "ffRatioMax" },
  {
    key: "recentPostCount",
    minParam: "recentPostCountMin",
    maxParam: "recentPostCountMax",
  },
  {
    key: "avgLikesRecent",
    minParam: "avgLikesRecentMin",
    maxParam: "avgLikesRecentMax",
  },
  {
    key: "avgCommentsRecent",
    minParam: "avgCommentsRecentMin",
    maxParam: "avgCommentsRecentMax",
  },
  {
    key: "avgEngRecent",
    minParam: "avgEngRecentMin",
    maxParam: "avgEngRecentMax",
  },
  {
    key: "engRateRecent",
    minParam: "engRateRecentMin",
    maxParam: "engRateRecentMax",
  },
  {
    key: "avgViewsRecent",
    minParam: "avgViewsRecentMin",
    maxParam: "avgViewsRecentMax",
  },
  {
    key: "relatedPostCount",
    minParam: "relatedPostCountMin",
    maxParam: "relatedPostCountMax",
  },
  {
    key: "avgLikesRelated",
    minParam: "avgLikesRelatedMin",
    maxParam: "avgLikesRelatedMax",
  },
  {
    key: "avgCommentsRelated",
    minParam: "avgCommentsRelatedMin",
    maxParam: "avgCommentsRelatedMax",
  },
  {
    key: "avgEngRelated",
    minParam: "avgEngRelatedMin",
    maxParam: "avgEngRelatedMax",
  },
  {
    key: "engRateRelated",
    minParam: "engRateRelatedMin",
    maxParam: "engRateRelatedMax",
  },
  {
    key: "avgViewsRelated",
    minParam: "avgViewsRelatedMin",
    maxParam: "avgViewsRelatedMax",
  },
];

const NUMERIC_RANGE_FILTER_MAP = new Map(
  NUMERIC_RANGE_FILTERS.map((x) => [x.key, x]),
);

function normalizeNumericQueryValue(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return "";
  return String(n);
}

async function fetchWorkspaces() {
  const res = await apiFetch("/api/workspaces");
  const json = await res.json().catch(() => null);

  if (!res.ok || !json?.success) {
    const err = new Error(
      json?.error?.message ||
        `workspace一覧の取得に失敗しました: [${res.status}] ${res.statusText}`,
    );
    err.status = res.status;
    err.code = json?.error?.code || null;
    throw err;
  }

  return json.data;
}

export default function CreatorsPage() {
  // NOTE: Sidebar + main left padding are provided by AppShell (root layout).
  const state = useCreatorsPageState();

  const { setBlocked: setLeftPaneBlocked } = useLeftPaneBlocker();

  const {
    selectedCreator,
    setSelectedCreator,
    drawerActiveTab,
    setDrawerActiveTab,
    searchInput,
    setSearchInput,
    search,
    setSearch,
    platformFilter,
    setPlatformFilter,
    sort,
    setSort,
    archiveFilter,
    setArchiveFilter,
    page,
    setPage,
    pageSize,
    setPageSize,
    hydrated,
    setHydrated,
    addToListOpen,
    setAddToListOpen,
    addCreatorOpen,
    setAddCreatorOpen,
    manualPlatform,
    setManualPlatform,
    manualUsername,
    setManualUsername,
    manualUsernamesText,
    setManualUsernamesText,
    manualBatchPending,
    setManualBatchPending,
    manualError,
    setManualError,
    manualResults,
    setManualResults,
    manualAccepted,
    setManualAccepted,
    highlightedCreatorId,
    setHighlightedCreatorId,
  } = state;

  // ✅ Bulk action modal state (page.jsxに集約)
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkModalMode, setBulkModalMode] = useState("confirm"); // "confirm" | "input"
  const [bulkModalTitle, setBulkModalTitle] = useState("");
  const [bulkModalMessage, setBulkModalMessage] = useState("");
  const [bulkModalConfirmLabel, setBulkModalConfirmLabel] = useState("実行");
  const [bulkModalInputValue, setBulkModalInputValue] = useState("");
  const [bulkModalAction, setBulkModalAction] = useState(null); // "archive" | "restore" | "addLabels" | "removeLabels"

  // ✅ URL唯一ソース（labels/listId）
  // - useUrlSync / useCreatorsPageState は変更禁止なので、ここでURLから派生値を作る
  // - UI操作時のみ router.push() でURL更新（page=1にリセット）
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { push: routerPush } = useRouter();

  const searchParamsString = useMemo(() => {
    try {
      return searchParams.toString();
    } catch {
      return "";
    }
  }, [searchParams]);

  const { labels: labelsSelected } = useMemo(() => {
    const raw = searchParams.get("labels") || "";
    return normalizeLabelsFromCsvParam(raw);
  }, [searchParamsString, searchParams]);

  const listIdSelected = useMemo(() => {
    const raw = searchParams.get("listId") || "";
    return normalizePositiveIntOrNull(raw);
  }, [searchParamsString, searchParams]);

  const runIdSelected = useMemo(() => {
    const raw = searchParams.get("runId") || "";
    const n = normalizePositiveIntOrNull(raw);
    return n ? String(n) : "all";
  }, [searchParamsString, searchParams]);

  const numericRangeValues = useMemo(() => {
    const next = {};
    NUMERIC_RANGE_FILTERS.forEach(({ key, minParam, maxParam }) => {
      const min = normalizeNumericQueryValue(searchParams.get(minParam));
      const max = normalizeNumericQueryValue(searchParams.get(maxParam));
      if (min || max) {
        next[key] = { min, max };
      }
    });
    return next;
  }, [searchParamsString, searchParams]);

  const numericRangeQueryParams = useMemo(() => {
    const next = {};
    NUMERIC_RANGE_FILTERS.forEach(({ minParam, maxParam }) => {
      const min = normalizeNumericQueryValue(searchParams.get(minParam));
      const max = normalizeNumericQueryValue(searchParams.get(maxParam));
      if (min) next[minParam] = min;
      if (max) next[maxParam] = max;
    });
    return next;
  }, [searchParamsString, searchParams]);

  const handleChangeLabelsSelected = useCallback(
    (nextLabelsArray) => {
      const normalized = normalizeLabelsFromCsvParam(
        (Array.isArray(nextLabelsArray) ? nextLabelsArray : [])
          .map((x) => String(x || "").trim())
          .filter(Boolean)
          .join(","),
      );

      const sp = new URLSearchParams(searchParamsString);
      if (normalized.key) sp.set("labels", normalized.key);
      else sp.delete("labels");

      // always reset page=1
      sp.set("page", "1");
      routerPush(`${pathname}?${sp.toString()}`);
      setPage(1);
    },
    [pathname, routerPush, searchParamsString, setPage],
  );

  const handleChangeListIdSelected = useCallback(
    (raw) => {
      const n = normalizePositiveIntOrNull(String(raw || ""));
      const sp = new URLSearchParams(searchParamsString);

      if (n) sp.set("listId", String(n));
      else sp.delete("listId");

      // always reset page=1
      sp.set("page", "1");
      routerPush(`${pathname}?${sp.toString()}`);
      setPage(1);
    },
    [pathname, routerPush, searchParamsString, setPage],
  );

  const handleChangeRunIdSelected = useCallback(
    (raw) => {
      const n = normalizePositiveIntOrNull(String(raw || ""));
      const sp = new URLSearchParams(searchParamsString);

      if (n) sp.set("runId", String(n));
      else sp.delete("runId");

      // always reset page=1
      sp.set("page", "1");
      routerPush(`${pathname}?${sp.toString()}`);
      setPage(1);
    },
    [pathname, routerPush, searchParamsString, setPage],
  );

  const handleApplyNumericRange = useCallback(
    (key, range) => {
      const def = NUMERIC_RANGE_FILTER_MAP.get(String(key || ""));
      if (!def) return;

      const sp = new URLSearchParams(searchParamsString);
      const min = normalizeNumericQueryValue(range?.min);
      const max = normalizeNumericQueryValue(range?.max);

      if (min) sp.set(def.minParam, min);
      else sp.delete(def.minParam);

      if (max) sp.set(def.maxParam, max);
      else sp.delete(def.maxParam);

      sp.set("page", "1");
      routerPush(`${pathname}?${sp.toString()}`);
      setPage(1);
    },
    [pathname, routerPush, searchParamsString, setPage],
  );

  const handleResetNumericRange = useCallback(
    (key) => {
      const def = NUMERIC_RANGE_FILTER_MAP.get(String(key || ""));
      if (!def) return;
      const sp = new URLSearchParams(searchParamsString);
      sp.delete(def.minParam);
      sp.delete(def.maxParam);
      sp.set("page", "1");
      routerPush(`${pathname}?${sp.toString()}`);
      setPage(1);
    },
    [pathname, routerPush, searchParamsString, setPage],
  );

  // NOTE: ownerAllowlist は deprecated。
  // Workspace 内権限（workspace_members.role）を /api/workspaces の結果から取る。
  const desiredWorkspaceId = getStoredWorkspaceId();
  const { data: workspacesData } = useQuery({
    queryKey: ["workspaces", desiredWorkspaceId || "none"],
    queryFn: fetchWorkspaces,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  const currentWorkspaceRole = useMemo(() => {
    const wsList = workspacesData?.workspaces || [];
    const currentWorkspaceId = workspacesData?.currentWorkspaceId || null;
    const currentStr = currentWorkspaceId ? String(currentWorkspaceId) : null;
    if (!currentStr) return null;

    const current = wsList.find((w) => String(w?.id) === currentStr);
    return current?.role || null;
  }, [workspacesData]);

  const isOwnerLike = currentWorkspaceRole === "owner";

  useUrlSync({
    hydrated,
    setHydrated,
    setPage,
    setPageSize,
    setSort,
    setPlatformFilter,
    setSearchInput,
    setSearch,
    setArchiveFilter,
    page,
    pageSize,
    sort,
    archiveFilter,
    platformFilter,
    search,
  });

  useSearchDebounce({ searchInput, hydrated, setPage, setSearch, search });

  const {
    items,
    total,
    page: currentPage,
    pageSize: currentPageSize,
    isLoading,
    error,
  } = useCreators({
    page,
    pageSize,
    search,
    platform: platformFilter === "all" ? undefined : platformFilter,
    archiveFilter,
    sort,
    labels: labelsSelected,
    listId: listIdSelected,
    runId: runIdSelected === "all" ? null : runIdSelected,
    numericRangeFilters: numericRangeQueryParams,
  });

  // ✅ labels候補 / lists候補
  const { data: labelsData, isLoading: isLabelsLoading } = useQuery({
    queryKey: ["creators-labels", desiredWorkspaceId || "none"],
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
    // enabled: Boolean(desiredWorkspaceId), // ❌ do not gate: workspace is resolved server-side
    refetchOnWindowFocus: false,
  });

  const labelsOptions = useMemo(() => {
    const arr = labelsData?.labels;
    return Array.isArray(arr) ? arr : [];
  }, [labelsData]);

  const { data: listsData, isLoading: isListsLoading } = useQuery({
    queryKey: ["lists", desiredWorkspaceId || "none", "pageSize200"],
    queryFn: async () => {
      const res = await apiFetch(
        "/api/lists?page=1&pageSize=200&sort=updated_desc",
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `リスト一覧の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      return json.data;
    },
    // enabled: Boolean(desiredWorkspaceId), // ❌ do not gate
    refetchOnWindowFocus: false,
  });

  const listsOptions = useMemo(() => {
    const arr = listsData?.items;
    return Array.isArray(arr) ? arr : [];
  }, [listsData]);

  const creatorIds = useMemo(
    () => items.map((c) => c.id).filter(Boolean),
    [items],
  );

  const {
    selectedSet,
    selectedCount,
    toggleSelect,
    toggleSelectAll,
    clearSelection,
  } = useCreatorSelection({ creatorIds });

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

  const handleChangePlatform = (value) => {
    setPlatformFilter(value);
    setPage(1);
  };

  const handleChangeArchiveFilter = (value) => {
    setArchiveFilter(value);
    setPage(1);
  };

  const handleChangePageSize = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return;
    const safe = Math.min(Math.max(Math.trunc(n), 1), 200);
    setPageSize(safe);
    setPage(1);
  };

  const handleChangeSearch = (event) => {
    setSearchInput(event.target.value);
  };

  const handlePrevPage = () => {
    if (effectivePage <= 1) return;
    setPage((prev) => (prev > 1 ? prev - 1 : prev));
  };

  const handleNextPage = () => {
    if (effectivePage >= totalPages) return;
    setPage((prev) => prev + 1);
  };

  const handleDownloadCsv = async () => {
    if (!isOwnerLike) return;
    await handleCreatorsCsvExport({
      search,
      platformFilter,
      archiveFilter,
      sort,
      labels: labelsSelected,
      listId: listIdSelected,
      runId: runIdSelected === "all" ? null : runIdSelected,
      numericRangeFilters: numericRangeQueryParams,
    });
  };

  const {
    bulkMutation,
    executeBulkArchive,
    executeBulkRestore,
    executeBulkAddLabels,
    executeBulkRemoveLabels,
  } = useBulkOperations({ selectedSet, clearSelection, isOwnerLike });

  const closeBulkModal = useCallback(() => {
    if (bulkMutation.isPending) return;
    setBulkModalOpen(false);
    setBulkModalAction(null);
  }, [bulkMutation.isPending]);

  const openArchiveModal = useCallback(() => {
    if (!isOwnerLike || selectedSet.size === 0) return;
    setBulkModalAction("archive");
    setBulkModalMode("confirm");
    setBulkModalTitle("アーカイブ");
    setBulkModalMessage(
      `選択中の ${selectedSet.size} 件をアーカイブします。よろしいですか？`,
    );
    setBulkModalConfirmLabel("アーカイブする");
    setBulkModalInputValue("");
    setBulkModalOpen(true);
  }, [isOwnerLike, selectedSet]);

  const openRestoreModal = useCallback(() => {
    if (!isOwnerLike || selectedSet.size === 0) return;
    setBulkModalAction("restore");
    setBulkModalMode("confirm");
    setBulkModalTitle("復元");
    setBulkModalMessage(
      `選択中の ${selectedSet.size} 件を復元します。よろしいですか？`,
    );
    setBulkModalConfirmLabel("復元する");
    setBulkModalInputValue("");
    setBulkModalOpen(true);
  }, [isOwnerLike, selectedSet]);

  const openAddLabelsModal = useCallback(() => {
    if (!isOwnerLike || selectedSet.size === 0) return;
    setBulkModalAction("addLabels");
    setBulkModalMode("input");
    setBulkModalTitle("ラベル追加");
    setBulkModalMessage("追加するラベル（カンマ区切り）を入力してください");
    setBulkModalConfirmLabel("追加する");
    setBulkModalInputValue("");
    setBulkModalOpen(true);
  }, [isOwnerLike, selectedSet]);

  const openRemoveLabelsModal = useCallback(() => {
    if (!isOwnerLike || selectedSet.size === 0) return;
    setBulkModalAction("removeLabels");
    setBulkModalMode("input");
    setBulkModalTitle("ラベル削除");
    setBulkModalMessage(
      "削除するラベル（カンマ区切り）を入力してください\n※対象ラベルが付いていないクリエイターは変更されません",
    );
    setBulkModalConfirmLabel("削除する");
    setBulkModalInputValue("");
    setBulkModalOpen(true);
  }, [isOwnerLike, selectedSet]);

  const handleBulkModalConfirm = useCallback(async () => {
    if (!bulkModalAction) return;

    try {
      if (bulkModalAction === "archive") {
        await executeBulkArchive();
        closeBulkModal();
        return;
      }

      if (bulkModalAction === "restore") {
        await executeBulkRestore();
        closeBulkModal();
        return;
      }

      if (bulkModalAction === "addLabels") {
        await executeBulkAddLabels(bulkModalInputValue);
        closeBulkModal();
        return;
      }

      if (bulkModalAction === "removeLabels") {
        await executeBulkRemoveLabels(bulkModalInputValue);
        closeBulkModal();
      }
    } catch (e) {
      console.error(e);
      toast.error(e?.message || "一括操作に失敗しました");
      // ✅ エラー時は閉じない（入力を修正できるように）
    }
  }, [
    bulkModalAction,
    bulkModalInputValue,
    closeBulkModal,
    executeBulkAddLabels,
    executeBulkArchive,
    executeBulkRemoveLabels,
    executeBulkRestore,
  ]);

  const openAddToList = useCallback(() => {
    if (!isOwnerLike) return;
    if (selectedSet.size === 0) return;
    setAddToListOpen(true);
  }, [isOwnerLike, selectedSet, setAddToListOpen]);

  const canShowBulkArchive = archiveFilter === "active";
  const canShowBulkRestore = archiveFilter === "archived";
  const canShowBulkArchiveActions = canShowBulkArchive || canShowBulkRestore;

  const { parsedManualUsernames, manualAddMutation, submitManualAdd } =
    useManualCreatorAdd({
      isOwnerLike,
      manualPlatform,
      manualUsername,
      manualUsernamesText,
      manualBatchPending,
      setManualBatchPending,
      setManualError,
      setManualResults,
      setManualAccepted,
      setPage,
      setSearchInput,
      setSearch,
      setHighlightedCreatorId,
      setArchiveFilter,
    });

  // Header action buttons
  const csvButtonBase =
    "inline-flex items-center gap-2 px-3 py-1.5 rounded-[10px] border border-[#D2D2D7] bg-white text-sm font-medium text-[#3C3C43] hover:bg-[#F5F5F7] whitespace-nowrap";
  const primaryButtonBase =
    "h-8 px-3 rounded-[10px] border border-[#007AFF] bg-[#007AFF] hover:bg-[#006BE6] text-white text-sm font-medium whitespace-nowrap inline-flex items-center justify-center shadow-[0_1px_2px_rgba(0,0,0,0.08)]";
  const pageSizeControlClass =
    "h-8 rounded-[10px] border border-[#D2D2D7] bg-white text-[#6E6E73] text-sm px-2 inline-flex items-center gap-2";

  // shared gutter (must be OUTSIDE scroll area)
  const gutterClassName = "w-10 flex-shrink-0 bg-[#F5F5F7]";

  const isDrawerOpen = Boolean(selectedCreator);

  // Block ALL left-side UI (sidebar + header + list/table) while the right Drawer is open.
  useEffect(() => {
    setLeftPaneBlocked(isDrawerOpen);
    return () => {
      // Safety: ensure overlay never lingers if the page unmounts while Drawer is open.
      setLeftPaneBlocked(false);
    };
  }, [isDrawerOpen, setLeftPaneBlocked]);

  const handleSortChange = useCallback(
    (nextSort) => {
      // nextSort: string | null
      setSort(nextSort);
      setPage(1);
    },
    [setSort, setPage],
  );

  return (
    <>
      <HeaderBar className="bg-[#F3F4F6] z-[70]" paddingClassName="px-0">
        <CreatorsHeaderControls
          title="クリエイター"
          count={totalCount}
          searchInput={searchInput}
          onChangeSearch={handleChangeSearch}
          platformFilter={platformFilter}
          onChangePlatform={handleChangePlatform}
          archiveFilter={archiveFilter}
          onChangeArchiveFilter={handleChangeArchiveFilter}
          labelsSelected={labelsSelected}
          labelsOptions={labelsOptions}
          isLabelsLoading={isLabelsLoading}
          onChangeLabelsSelected={handleChangeLabelsSelected}
          listIdSelected={listIdSelected}
          listsOptions={listsOptions}
          isListsLoading={isListsLoading}
          onChangeListIdSelected={handleChangeListIdSelected}
          showRunFilter
          runIdSelected={runIdSelected}
          onChangeRunIdSelected={handleChangeRunIdSelected}
          numericRangeValues={numericRangeValues}
          onApplyNumericRange={handleApplyNumericRange}
          onResetNumericRange={handleResetNumericRange}
          selectedCount={selectedCount}
          onClearSelection={clearSelection}
          isOwnerLike={isOwnerLike}
          canShowBulkArchiveActions={canShowBulkArchiveActions}
          canShowBulkRestore={canShowBulkRestore}
          onBulkRestore={openRestoreModal}
          onBulkArchive={openArchiveModal}
          onBulkAddLabels={openAddLabelsModal}
          onBulkRemoveLabels={openRemoveLabelsModal}
          onOpenAddToList={openAddToList}
          isBulkPending={bulkMutation.isPending}
          headerActions={
            <>
              <div className={pageSizeControlClass}>
                <span>表示件数</span>
                <select
                  value={String(pageSize)}
                  onChange={(e) => handleChangePageSize(e.target.value)}
                  className="h-6 min-w-[58px] bg-transparent text-[#6E6E73] focus:outline-none"
                  aria-label="表示件数"
                >
                  <option value="50">50</option>
                  <option value="100">100</option>
                  <option value="200">200</option>
                </select>
              </div>

              {isOwnerLike ? (
                <>
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className={csvButtonBase}
                  >
                    <i
                      className="fa-solid fa-download text-[12px]"
                      aria-hidden="true"
                    />
                    CSVダウンロード
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManualError(null);
                      setManualResults([]);
                      setManualAccepted(false);
                      setManualUsername("");
                      setManualUsernamesText("");
                      setAddCreatorOpen(true);
                    }}
                    className={primaryButtonBase}
                    title="クリエイターを手動で追加します"
                  >
                    + クリエイター追加
                  </button>
                </>
              ) : null}
            </>
          }
        />
      </HeaderBar>

      {/* Fixed-height page area below the header. Page itself does NOT scroll. */}
      <div className="w-full max-w-none h-[calc(100vh-var(--header-height))] min-h-0 flex flex-col overflow-hidden bg-[#F5F5F7] relative">
        {/* Overlay is handled globally by AppShell (so it also blocks the left sidebar). */}

        {/* middle: table area with integrated pagination */}
        {/* add bottom padding so the card doesn't stick to the screen bottom */}
        <div className="flex-1 min-h-0 overflow-hidden bg-[#F5F5F7] flex pt-3 pb-4">
          {/* left gutter */}
          <div className={gutterClassName} aria-hidden="true" />

          {/* table container with integrated pagination */}
          <div className="flex-1 min-h-0 overflow-hidden bg-transparent">
            <CreatorsListTable
              items={items}
              onRowClick={setSelectedCreator}
              thumbnailsByCreatorId={thumbnailsByCreatorId}
              isThumbnailsLoading={isThumbnailsLoading}
              thumbnailsError={thumbnailsError}
              statsByCreatorId={statsByCreatorId}
              isStatsLoading={isStatsLoading}
              statsError={statsError}
              selectedIds={selectedSet}
              onToggleSelect={toggleSelect}
              onToggleSelectAll={toggleSelectAll}
              highlightedCreatorId={highlightedCreatorId}
              isLoading={isLoading}
              error={error}
              totalCount={totalCount}
              showingFrom={showingFrom}
              showingTo={showingTo}
              effectivePage={effectivePage}
              totalPages={totalPages}
              onPrevPage={handlePrevPage}
              onNextPage={handleNextPage}
              // ✅ server-sort mode (client-side sort disabled)
              sortMode="server"
              sort={sort}
              onSortChange={handleSortChange}
            />
          </div>

          {/* right gutter */}
          <div className={gutterClassName} aria-hidden="true" />
        </div>
      </div>

      <BulkActionModal
        open={bulkModalOpen}
        onClose={closeBulkModal}
        mode={bulkModalMode}
        title={bulkModalTitle}
        message={bulkModalMessage}
        inputValue={bulkModalInputValue}
        onInputChange={setBulkModalInputValue}
        inputLabel={
          bulkModalAction === "addLabels"
            ? "追加するラベル"
            : bulkModalAction === "removeLabels"
              ? "削除するラベル"
              : "入力"
        }
        inputPlaceholder={
          bulkModalAction === "addLabels"
            ? "例: 芸能人, ギフティング"
            : bulkModalAction === "removeLabels"
              ? "例: PR案件"
              : ""
        }
        onConfirm={handleBulkModalConfirm}
        confirmLabel={bulkModalConfirmLabel}
        isPending={bulkMutation.isPending}
      />

      <AddCreatorModal
        open={addCreatorOpen}
        onClose={() => {
          setAddCreatorOpen(false);
          setManualAccepted(false);
        }}
        manualPlatform={manualPlatform}
        onChangeManualPlatform={setManualPlatform}
        manualUsernamesText={manualUsernamesText}
        onChangeManualUsernamesText={setManualUsernamesText}
        parsedManualUsernames={parsedManualUsernames}
        manualError={manualError}
        manualResults={manualResults}
        accepted={manualAccepted}
        onSubmit={submitManualAdd}
        isPending={manualAddMutation.isPending || manualBatchPending}
      />

      <AddToListModal
        open={addToListOpen}
        onClose={() => setAddToListOpen(false)}
        creatorIds={Array.from(selectedSet)}
        isOwnerLike={isOwnerLike}
        onAdded={clearSelection}
      />

      <CreatorDrawer
        creator={selectedCreator}
        onClose={() => setSelectedCreator(null)}
        isOwnerLike={isOwnerLike}
        activeTab={drawerActiveTab}
        onChangeTab={setDrawerActiveTab}
      />
    </>
  );
}
