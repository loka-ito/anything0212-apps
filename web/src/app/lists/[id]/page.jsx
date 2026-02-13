"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";
import { downloadCsv } from "@/utils/downloadCsv";
import { HeaderBar } from "@/components/HeaderBar";
import { CreatorsListTable } from "@/components/CreatorsList/CreatorsListTable";
import { CreatorDrawer } from "@/components/CreatorDrawer/CreatorDrawer";
import { useLeftPaneBlocker } from "@/components/AppShell";
import { useListCreators } from "@/hooks/useListCreators";
import { useCreatorSelection } from "@/hooks/useCreatorSelection";
import { useCreatorsThumbnails } from "@/hooks/useCreatorsThumbnails";
import { useCreatorsStats } from "@/hooks/useCreatorsStats";
import { usePaginationCalculations } from "@/hooks/usePaginationCalculations";
import BulkActionModal from "@/components/BulkActionModal";
import ListBulkActionBar from "@/components/Lists/ListBulkActionBar";
import AddCreatorsToListModal from "@/components/Lists/AddCreatorsToListModal";
import useUser from "@/utils/useUser";

const EMPTY_ITEMS = [];
const EMPTY_THUMBS = {};
const EMPTY_STATS = {};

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

export default function ListJudgementWorkspacePage(props) {
  const { id } = props?.params || {};
  const workspaceId = getStoredWorkspaceId();

  const queryClient = useQueryClient();

  const { data: currentUser } = useUser();
  const isAuthenticated = Boolean(currentUser);

  // ✅ workspace role (match /creators behavior)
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

  const [selectedCreator, setSelectedCreator] = useState(null);
  const [drawerActiveTab, setDrawerActiveTab] = useState("default");
  const [toast, setToast] = useState(null);

  // ✅ bulk remove confirm modal
  const [bulkRemoveOpen, setBulkRemoveOpen] = useState(false);
  const [shareStopModalOpen, setShareStopModalOpen] = useState(false);
  const [shareActionPending, setShareActionPending] = useState(false);

  // ✅ add creators modal
  const [addCreatorsOpen, setAddCreatorsOpen] = useState(false);

  // filters
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  // ✅ NEW: server sort string (null = unsorted / server default)
  const [sort, setSort] = useState(null);

  // ✅ optimistic overlay（判定ステータスのみ。itemsをstateにコピーしない）
  // { [creatorId]: "unreviewed"|"ok"|"ng"|"hold" }
  const [optimisticUpdates, setOptimisticUpdates] = useState({});

  // keep latest optimisticUpdates for rollback without stale closure
  const optimisticRef = useRef({});
  useEffect(() => {
    optimisticRef.current = optimisticUpdates || {};
  }, [optimisticUpdates]);

  // reset optimistic overlay when list changes
  useEffect(() => {
    setOptimisticUpdates({});
    setSelectedCreator(null);
    setDrawerActiveTab("default");
    setBulkRemoveOpen(false);
    setAddCreatorsOpen(false);
    // ✅ NEW: keep existing default behavior when switching lists
    setSort(null);
  }, [id]);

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

  const {
    data: detailData,
    isLoading: detailLoading,
    error: detailError,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ["list-detail", workspaceId || "none", String(id || "")],
    enabled: !!id,
    queryFn: async () => {
      if (!id) return null;
      const res = await apiFetch(
        `/api/lists/${encodeURIComponent(String(id))}`,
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
    refetchOnWindowFocus: false,
  });

  const list = detailData?.list || null;
  const stats = detailData?.stats || null;

  const breadcrumbs = useMemo(() => {
    return [
      { label: "ホーム", href: "/" },
      { label: "リスト", href: "/lists" },
      { label: list?.name ? list.name : "詳細" },
    ];
  }, [list?.name]);

  const {
    items: serverItemsRaw,
    total,
    page: currentPage,
    pageSize: currentPageSize,
    isLoading,
    error,
  } = useListCreators({
    listId: id,
    page,
    pageSize,
    search,
    statusFilter,
    sort,
  });

  // ✅ 参照安定
  const serverItems = useMemo(() => {
    return Array.isArray(serverItemsRaw) ? serverItemsRaw : EMPTY_ITEMS;
  }, [serverItemsRaw]);

  // ✅ 表示用items（判定ステータスの optimistic overlay のみ）
  const displayItems = useMemo(() => {
    const overlay = optimisticUpdates || {};
    if (!serverItems.length) return serverItems;

    const overlayKeys = Object.keys(overlay);
    if (!overlayKeys.length) return serverItems;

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

  // ✅ selection は “表示中ページのitems” を元にする（optimisticRemovedは撤去したので単純でOK）
  const creatorIds = useMemo(
    () =>
      (Array.isArray(displayItems) ? displayItems : [])
        .map((c) => c?.id)
        .filter(Boolean),
    [displayItems],
  );

  const {
    selectedSet,
    selectedCount,
    toggleSelect,
    toggleSelectAll,
    clearSelection,
  } = useCreatorSelection({ creatorIds });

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

  const thumbnailsByCreatorId = useMemo(() => {
    const m = thumbnailsData?.items;
    return m && typeof m === "object" ? m : EMPTY_THUMBS;
  }, [thumbnailsData]);

  const statsByCreatorId = useMemo(() => {
    const m = statsData?.items;
    return m && typeof m === "object" ? m : EMPTY_STATS;
  }, [statsData]);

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

  const showToast = useCallback((message) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2600);
  }, []);

  // TableRow から渡ってくる row が wrapper の可能性に備える
  const getRawRow = useCallback((row) => row?._creatorRaw || row, []);

  const handleChangeJudgement = useCallback(
    async (creatorId, nextStatus) => {
      if (!id) return;

      const cid = String(creatorId || "").trim();
      const status = String(nextStatus || "")
        .trim()
        .toLowerCase();
      if (!cid || !status) return;

      // optimistic apply
      setOptimisticUpdates((prev) => ({
        ...(prev || {}),
        [cid]: status,
      }));

      // Drawer側も即時反映
      setSelectedCreator((prev) => {
        if (!prev) return prev;
        const pid = prev?.id != null ? String(prev.id) : "";
        if (pid !== cid) return prev;
        return { ...prev, judgementStatus: status, status };
      });

      try {
        const res = await apiFetch(
          `/api/lists/${encodeURIComponent(
            String(id),
          )}/creators/${encodeURIComponent(cid)}/status`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ judgementStatus: status }),
          },
        );
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(
            json?.error?.message ||
              `ステータス更新に失敗しました: [${res.status}] ${res.statusText}`,
          );
        }

        // ✅ UX: list creators を毎回refetchしない。statsだけ同期
        await refetchDetail();
      } catch (e) {
        console.error(e);

        // rollback: remove overlay for this creator
        setOptimisticUpdates((prev) => {
          const next = { ...(prev || {}) };
          delete next[cid];
          return next;
        });

        showToast(e?.message || "ステータス更新に失敗しました");
      }
    },
    [id, refetchDetail, showToast],
  );

  // ✅ A) optimisticRemoved撤去：invalidateで一覧更新する
  const removeFromListMutation = useMutation({
    mutationFn: async ({ creatorIds: ids }) => {
      if (!id) throw new Error("リストIDが不正です。");

      const res = await apiFetch(
        `/api/lists/${encodeURIComponent(String(id))}/creators`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "remove", creatorIds: ids }),
        },
      );

      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `解除に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      return json.data;
    },
    onSuccess: async (_data, variables) => {
      // ✅ required：一覧を再取得してUIを一致させる
      await queryClient.invalidateQueries({
        queryKey: ["list-creators", workspaceId || "none"],
        exact: false,
      });

      // nice-to-have: refresh counts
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
      setBulkRemoveOpen(false);

      // ✅ ページ空転ガード（現状仕様を維持）
      const removingAllVisible = Boolean(variables?.removingAllVisible);
      if (removingAllVisible && page > 1) {
        setPage(1);
      }

      showToast("このリストから解除しました");
    },
    onError: (e) => {
      console.error(e);
      showToast(e?.message || "解除に失敗しました");
    },
  });

  const openBulkRemoveModal = useCallback(() => {
    if (selectedCount === 0) return;
    setBulkRemoveOpen(true);
  }, [selectedCount]);

  const closeBulkRemoveModal = useCallback(() => {
    if (removeFromListMutation.isPending) return;
    setBulkRemoveOpen(false);
  }, [removeFromListMutation.isPending]);

  const handleConfirmBulkRemove = useCallback(async () => {
    if (!isOwnerLike) return;
    if (!id) return;
    if (selectedSet.size === 0) return;

    const ids = Array.from(selectedSet);

    // ✅ “現在ページに表示されている件数” を基準に空転ガード判定
    const currentVisibleCount = Array.isArray(displayItems)
      ? displayItems.length
      : 0;
    const removingAllVisible =
      ids.length > 0 && ids.length === currentVisibleCount;

    try {
      await removeFromListMutation.mutateAsync({
        creatorIds: ids,
        removingAllVisible,
      });
    } catch (e) {
      // onError shows toast; keep for safety
      console.error(e);
    }
  }, [displayItems, id, isOwnerLike, removeFromListMutation, selectedSet]);

  const bulkRemoveMessage = useMemo(() => {
    return `選択中の${selectedCount}件をこのリストから解除します。よろしいですか？`;
  }, [selectedCount]);

  const handleDownloadCsv = useCallback(async () => {
    if (!list?.id) return;

    const url = `/api/lists/${list.id}/export`;

    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const timestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
      now.getDate(),
    )}_${pad(now.getHours())}${pad(now.getMinutes())}`;

    const sanitize = (value) =>
      (value || "")
        .replace(/\s+/g, "-")
        .replace(/[^a-zA-Z0-9_\-]/g, "")
        .slice(0, 40);

    const namePart = list?.name ? `_${sanitize(list.name)}` : "";
    const filename = `ulka_list_${list.id}_${timestamp}${namePart}.csv`;

    try {
      await downloadCsv(url, filename);
    } catch (e) {
      console.error(e);
      showToast(e?.message || "CSVのダウンロードに失敗しました");
    }
  }, [list?.id, list?.name, showToast]);

  const publicUrl = useMemo(() => {
    if (!list?.publicToken) return "";
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/share/lists/${list.publicToken}`;
  }, [list?.publicToken]);

  const updateShareState = useCallback(
    async ({ enabled, successMessage, failureMessage }) => {
      if (!list?.id) return;
      setShareActionPending(true);
      try {
        const res = await apiFetch(
          `/api/lists/${encodeURIComponent(
            String(list.id),
          )}/rotate-public-token`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ enabled }),
          },
        );
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(
            json?.error?.message ||
              `${failureMessage}: [${res.status}] ${res.statusText}`,
          );
        }
        await refetchDetail();
        showToast(successMessage);
        return true;
      } catch (e) {
        console.error(e);
        showToast(e?.message || failureMessage);
        return false;
      } finally {
        setShareActionPending(false);
      }
    },
    [list?.id, refetchDetail, showToast],
  );

  const handleIssueShareUrl = useCallback(async () => {
    await updateShareState({
      enabled: true,
      successMessage: "共有URLを発行しました",
      failureMessage: "共有URLの発行に失敗しました",
    });
  }, [updateShareState]);

  const handleRegenerateShareUrl = useCallback(async () => {
    await updateShareState({
      enabled: true,
      successMessage: "共有URLを再生成しました",
      failureMessage: "共有URLの再生成に失敗しました",
    });
  }, [updateShareState]);

  const handleDisableShareUrl = useCallback(async () => {
    if (!list?.publicToken) return;
    setShareStopModalOpen(true);
  }, [list?.publicToken]);

  const handleConfirmDisableShare = useCallback(async () => {
    const ok = await updateShareState({
      enabled: false,
      successMessage: "共有を停止しました",
      failureMessage: "共有停止に失敗しました",
    });
    if (ok) {
      setShareStopModalOpen(false);
    }
  }, [updateShareState]);

  const handleCopyShareUrl = useCallback(async () => {
    if (!publicUrl) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(publicUrl);
      } else {
        const el = document.createElement("textarea");
        el.value = publicUrl;
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      showToast("共有URLをコピーしました");
    } catch (e) {
      console.error(e);
      showToast("コピーに失敗しました");
    }
  }, [publicUrl, showToast]);

  const { setBlocked: setLeftPaneBlocked } = useLeftPaneBlocker();
  const isDrawerOpen = Boolean(selectedCreator);

  useEffect(() => {
    setLeftPaneBlocked(isDrawerOpen);
    return () => setLeftPaneBlocked(false);
  }, [isDrawerOpen, setLeftPaneBlocked]);

  const handleClickCard = (key) => {
    const next = statusFilter === key ? "all" : key;
    setStatusFilter(next);
    setPage(1);
  };

  const handleSortChange = useCallback((nextSort) => {
    setSort(nextSort);
    setPage(1);
  }, []);

  const judgementCountCards = useMemo(() => {
    const s = stats || {};
    return [
      {
        key: "unreviewed",
        label: "未判定",
        value: Number(s.unreviewedCount || 0),
        tone: "text-[#6B7280]",
      },
      {
        key: "ok",
        label: "OK",
        value: Number(s.okCount || 0),
        tone: "text-[#16A34A]",
      },
      {
        key: "ng",
        label: "NG",
        value: Number(s.ngCount || 0),
        tone: "text-[#DC2626]",
      },
      {
        key: "hold",
        label: "保留",
        value: Number(s.holdCount || 0),
        tone: "text-[#D97706]",
      },
    ];
  }, [stats]);

  const csvButtonBase =
    "inline-flex items-center gap-2 px-3 py-1.5 rounded-[10px] border border-[#D2D2D7] bg-white text-sm font-medium text-[#3C3C43] hover:bg-[#F5F5F7] whitespace-nowrap";
  const primaryButtonBase =
    "h-8 px-3 rounded-[10px] border border-[#007AFF] bg-[#007AFF] hover:bg-[#006BE6] text-white text-sm font-medium whitespace-nowrap inline-flex items-center justify-center shadow-[0_1px_2px_rgba(0,0,0,0.08)]";
  const secondaryButtonBase =
    "h-8 px-3 rounded-[10px] border border-[#D2D2D7] bg-white text-[#3C3C43] text-sm font-medium whitespace-nowrap inline-flex items-center justify-center hover:bg-[#F5F5F7]";
  const pageSizeControlClass =
    "h-8 rounded-[10px] border border-[#D2D2D7] bg-white text-[#6E6E73] text-sm px-2 inline-flex items-center gap-2";

  const gutterClassName = "w-10 flex-shrink-0 bg-[#F5F5F7]";

  return (
    <>
      <HeaderBar breadcrumbs={breadcrumbs} className="bg-[#F5F5F7] z-[70]" />

      <div className="w-full max-w-none h-[calc(100vh-var(--header-height))] min-h-0 flex flex-col overflow-hidden bg-[#F5F5F7] relative">
        {/* Toast */}
        {toast ? (
          <div className="absolute top-4 right-4 z-[120] rounded-[10px] bg-[#1D1D1F] px-3 py-2 text-xs text-white shadow-[0_8px_24px_rgba(15,23,42,0.20)]">
            {toast}
          </div>
        ) : null}

        {/* controlsBar */}
        <div className="flex-shrink-0 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85 border-b border-[#E5E7EB] relative z-[80]">
          <div className="px-10 py-4">
            {detailLoading ? (
              <div className="text-sm text-[#6B7280]">読み込み中...</div>
            ) : detailError ? (
              <div className="text-sm text-[#B42318] bg-[#FEF3F2] border border-[#FECACA] rounded-[10px] px-3 py-2">
                {(detailError && detailError.message) || "取得に失敗しました"}
              </div>
            ) : !list ? (
              <div className="text-sm text-[#6B7280]">
                リストが見つかりませんでした。
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {/* title + actions */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-[#1D1D1F] truncate">
                      {list.name}
                    </div>
                    {list.description ? (
                      <div className="mt-0.5 text-xs text-[#6E6E73] whitespace-pre-wrap break-words">
                        {list.description}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap justify-end">
                    {list.publicToken ? (
                      <>
                        <input
                          readOnly
                          value={publicUrl}
                          onFocus={(e) => e.target.select()}
                          className="h-8 w-full sm:w-[360px] border border-[#D2D2D7] rounded-[10px] px-2 text-xs bg-[#FCFCFD] text-[#6E6E73]"
                        />
                        <button
                          type="button"
                          onClick={handleCopyShareUrl}
                          className={secondaryButtonBase}
                          disabled={shareActionPending}
                        >
                          コピー
                        </button>
                        {isOwnerLike ? (
                          <>
                            <button
                              type="button"
                              onClick={handleRegenerateShareUrl}
                              className={secondaryButtonBase}
                              title="共有URLを再生成します（既存URLは無効になります）"
                              disabled={shareActionPending}
                            >
                              再生成
                            </button>
                            <button
                              type="button"
                              onClick={handleDisableShareUrl}
                              className={secondaryButtonBase}
                              title="共有を停止し、現在の共有URLを無効化します"
                              disabled={shareActionPending}
                            >
                              共有停止
                            </button>
                          </>
                        ) : null}
                      </>
                    ) : isOwnerLike ? (
                      <button
                        type="button"
                        onClick={handleIssueShareUrl}
                        className={secondaryButtonBase}
                        disabled={shareActionPending}
                      >
                        共有URLを発行
                      </button>
                    ) : (
                      <div className="text-xs text-[#6E6E73]">
                        共有URLはオーナーが発行できます。
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {judgementCountCards.map((c) => {
                    const active = statusFilter === c.key;
                    const border = active
                      ? "border-[#93C5FD]"
                      : "border-[#D2D2D7]";
                    const bg = active ? "bg-[#F0F7FF]" : "bg-white";

                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => handleClickCard(c.key)}
                        className={`text-left rounded-xl border ${border} ${bg} px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all hover:shadow-[0_6px_18px_rgba(15,23,42,0.08)]`}
                        title="クリックで絞り込み"
                      >
                        <div className={`text-sm font-semibold ${c.tone}`}>
                          {c.value}
                        </div>
                        <div className="text-[11px] text-[#6E6E73]">
                          {c.label}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* ✅ swap: ListBulkActionBar OR filters row */}
                <div className="min-h-[44px] flex items-center w-full">
                  {selectedCount > 0 ? (
                    <div className="w-full">
                      <ListBulkActionBar
                        selectedCount={selectedCount}
                        onClearSelection={clearSelection}
                        onBulkRemove={openBulkRemoveModal}
                        isOwnerLike={isOwnerLike}
                        isPending={removeFromListMutation.isPending}
                      />
                    </div>
                  ) : (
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
                            onChange={(e) =>
                              setPageSize(Number(e.target.value))
                            }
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
                        {isOwnerLike ? (
                          <button
                            type="button"
                            onClick={handleDownloadCsv}
                            className={csvButtonBase}
                            title="CSVダウンロード"
                          >
                            <i
                              className="fa-solid fa-download text-[12px]"
                              aria-hidden="true"
                            />
                            CSVダウンロード
                          </button>
                        ) : null}
                        {isOwnerLike ? (
                          <button
                            type="button"
                            onClick={() => setAddCreatorsOpen(true)}
                            className={primaryButtonBase}
                            title="このリストにクリエイターを追加"
                          >
                            + クリエイター追加
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>

                {!isAuthenticated ? (
                  <div className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FCD34D] rounded-[10px] px-3 py-2">
                    ログインが必要です（共有URLは未ログインでも判定できます）。
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* table area */}
        <div className="flex-1 min-h-0 overflow-hidden bg-[#F5F5F7] flex pt-3 pb-4">
          <div className={gutterClassName} aria-hidden="true" />

          <div className="flex-1 min-h-0 overflow-hidden bg-[#F5F5F7]">
            <CreatorsListTable
              items={displayItems}
              onRowClick={(row) => setSelectedCreator(getRawRow(row))}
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
              getJudgementValue={(row) => {
                const raw = getRawRow(row);
                return raw?.judgementStatus || raw?.status;
              }}
              // ✅ NEW: server-sort mode (client-side sort disabled)
              sortMode="server"
              sort={sort}
              onSortChange={handleSortChange}
            />
          </div>

          <div className={gutterClassName} aria-hidden="true" />
        </div>
      </div>

      <BulkActionModal
        open={bulkRemoveOpen}
        onClose={closeBulkRemoveModal}
        mode="confirm"
        title="リストから解除"
        message={bulkRemoveMessage}
        confirmLabel="解除する"
        isPending={removeFromListMutation.isPending}
        onConfirm={handleConfirmBulkRemove}
      />

      <BulkActionModal
        open={shareStopModalOpen}
        onClose={() => {
          if (!shareActionPending) setShareStopModalOpen(false);
        }}
        mode="confirm"
        title="共有停止"
        message="共有を停止しますか？現在の共有URLは無効になります。"
        confirmLabel="停止する"
        isPending={shareActionPending}
        onConfirm={handleConfirmDisableShare}
      />

      <AddCreatorsToListModal
        open={addCreatorsOpen}
        onClose={() => setAddCreatorsOpen(false)}
        listId={id}
        listName={list?.name || ""}
        isOwnerLike={isOwnerLike}
      />

      <CreatorDrawer
        creator={selectedCreator}
        onClose={() => setSelectedCreator(null)}
        isOwnerLike={isOwnerLike}
        activeTab={drawerActiveTab}
        onChangeTab={setDrawerActiveTab}
        enableJudgementControls={true}
        judgementValue={
          selectedCreator?.judgementStatus || selectedCreator?.status
        }
        onChangeJudgement={handleChangeJudgement}
        contextListId={id}
      />
    </>
  );
}
