"use client";

import React, {
  useState,
  useMemo,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";
import { PostModal } from "@/components/ContentsPage/PostModal";
import {
  usePostNormalization,
  useSelectedPostNormalization,
} from "@/hooks/usePostNormalization";
import { usePostModalNavigation } from "@/hooks/usePostModalNavigation";
import { ThumbnailRail } from "./ThumbnailRail";
import { PlatformBadge } from "./PlatformBadge";
import { ActionPanel } from "./ActionPanel";
import { TableHeader } from "./TableHeader";
import { TableRow } from "./TableRow";
import { LabelPannel, ProjectPanel, Alert, FDmSender } from "./ModalStubs";
import { columns, numericColumns } from "./tableColumns";
import { useTableData } from "./useTableData";
import { useTableSort } from "@/hooks/useTableSort";
import { useColumnResize } from "@/hooks/useColumnResize";
import { Pagination } from "@/components/CreatorsPage/Pagination";
import {
  COLUMN_KEY_TO_SORT_BASE,
  nextSortCycle,
  parseSort,
  sortStringToColumnKey,
} from "@/utils/sortUtils";

// ✅ Keep base column definitions stable (do not build in render)
const BASE_COLUMNS = Array.isArray(columns) ? columns : [];
const JUDGEMENT_COLUMN = {
  key: "judgement",
  label: "判定",
  sortable: false,
};

// ✅ Stable empty maps to avoid useEffect loops in useTableData
const EMPTY_MAP = {};

function ClientSortedTable({
  tableRef,
  effectiveColumns,
  columnWidths,
  numericColumns,
  selectedRows,
  tableData,
  onSelectAll,
  onResizeStart,
  renderRow,
  showSelection = true,
}) {
  const { sortColumn, sortDirection, sortedData, handleSort } =
    useTableSort(tableData);

  // ✅ IMPORTANT:
  // ロードやソートで一瞬 empty になるケースがある。
  // table を消さず、空は tbody で表現してヘッダーを維持する。
  const hasItems = Array.isArray(sortedData) && sortedData.length > 0;

  return (
    <>
      <table
        ref={tableRef}
        className="w-full"
        style={{ borderCollapse: "separate", borderSpacing: 0 }}
      >
        <TableHeader
          columns={effectiveColumns}
          columnWidths={columnWidths}
          sortColumn={sortColumn}
          sortDirection={sortDirection}
          numericColumns={numericColumns}
          selectedRows={selectedRows}
          tableData={tableData}
          onSort={handleSort}
          onSelectAll={onSelectAll}
          onResizeStart={onResizeStart}
          showSelection={showSelection}
        />

        <tbody className="divide-y divide-gray-200">
          {hasItems ? (
            sortedData.map(renderRow)
          ) : (
            <tr>
              <td
                colSpan={
                  (Array.isArray(effectiveColumns)
                    ? effectiveColumns.length
                    : 0) + (showSelection ? 1 : 0)
                }
                className="py-10 text-center text-sm text-[#6E6E73] px-4"
              >
                クリエイターが見つかりません。
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

function ServerSortedTable({
  tableRef,
  effectiveColumns,
  columnWidths,
  numericColumns,
  selectedRows,
  tableData,
  sort,
  onSortChange,
  onSelectAll,
  onResizeStart,
  renderRow,
  showSelection = true,
}) {
  const { direction } = parseSort(sort);
  const activeColumnKey = sortStringToColumnKey(sort);

  // TableHeader expects (sortColumn, sortDirection) for icon only.
  const sortColumn = activeColumnKey || null;
  const sortDirection = direction || null;

  const handleSort = useCallback(
    (columnKey) => {
      if (typeof onSortChange !== "function") return;
      const next = nextSortCycle(sort, columnKey);
      onSortChange(next);
    },
    [onSortChange, sort],
  );

  // ✅ IMPORTANT:
  // サーバーソートの再フェッチ中に items が一瞬空になるケースでも
  // table を消さず、tbody に空行を出してヘッダーを維持する。
  const hasItems = Array.isArray(tableData) && tableData.length > 0;

  return (
    <>
      <table
        ref={tableRef}
        className="w-full"
        style={{ borderCollapse: "separate", borderSpacing: 0 }}
      >
        <TableHeader
          columns={effectiveColumns}
          columnWidths={columnWidths}
          sortColumn={sortColumn}
          sortDirection={sortDirection}
          numericColumns={numericColumns}
          selectedRows={selectedRows}
          tableData={tableData}
          onSort={handleSort}
          onSelectAll={onSelectAll}
          onResizeStart={onResizeStart}
          showSelection={showSelection}
        />

        <tbody className="divide-y divide-gray-200">
          {hasItems ? (
            tableData.map(renderRow)
          ) : (
            <tr>
              <td
                colSpan={
                  (Array.isArray(effectiveColumns)
                    ? effectiveColumns.length
                    : 0) + (showSelection ? 1 : 0)
                }
                className="py-10 text-center text-sm text-[#6E6E73] px-4"
              >
                クリエイターが見つかりません。
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

function MainComponent({
  selectedRows = [],
  setSelectedRows = () => {},
  setHeaderKey = () => {},
  items = [],
  thumbnailsByCreatorId,
  isThumbnailsLoading,
  thumbnailsError,
  statsByCreatorId,
  isStatsLoading,
  statsError,
  onRowClick = () => {},
  highlightedCreatorId = null,
  isLoading = false,
  error = null,
  totalCount = 0,
  showingFrom = 0,
  showingTo = 0,
  effectivePage = 1,
  totalPages = 1,
  onPrevPage = () => {},
  onNextPage = () => {},

  // ✅ NEW (backward compatible)
  enableJudgementColumn = false,
  showAddButton = true,
  onChangeJudgement,
  getJudgementValue,

  // ✅ NEW: server-sort mode (all optional)
  sortMode = "client", // "client" | "server"
  sort = null, // string | null (server)
  onSortChange, // (nextSort: string | null) => void (server)
  showSelection = true,
  surfaceClassName = "h-full min-h-0 flex flex-col rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] overflow-hidden",
}) {
  const tableRef = useRef(null);

  const [showLabelModal, setShowLabelModal] = useState(false);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [selectedLabels, setSelectedLabels] = useState([]);
  const [selectedProjects, setSelectedProjects] = useState([]);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showDmSender, setShowDmSender] = useState(false);
  const [showActionPanel, setShowActionPanel] = useState(false);

  // ✅ NEW: PostModal state (opened from thumbnail rails)
  const workspaceId = getStoredWorkspaceId();
  const [modalRequest, setModalRequest] = useState(null);
  const [selectedPost, setSelectedPost] = useState(null);

  const handleOpenPostModal = useCallback(({ creator, kind, postUrl }) => {
    const creatorId = creator?.id;
    if (!creatorId || !postUrl) return;

    const platform = String(creator?.platform || "").toLowerCase();

    setModalRequest({
      creatorId,
      platform,
      kind,
      postUrl,
    });
    setSelectedPost(null);
  }, []);

  const postsQuery = useQuery({
    queryKey: [
      "creator-posts-for-modal",
      workspaceId || "none",
      modalRequest?.creatorId || "none",
      modalRequest?.kind || "none",
      modalRequest?.platform || "none",
    ],
    enabled: Boolean(modalRequest?.creatorId && modalRequest?.kind),
    queryFn: async () => {
      const creatorId = modalRequest?.creatorId;
      const kind = modalRequest?.kind;
      const platform = modalRequest?.platform;

      if (!creatorId || !kind) return [];

      const normalizeId = (it) => {
        const id =
          it?.id ??
          it?.contentId ??
          it?.platformPostId ??
          it?.postId ??
          it?.postUrl ??
          null;
        return { ...it, id };
      };

      if (kind === "related") {
        const res = await apiFetch(
          `/api/creators/${creatorId}/related-contents`,
        );
        if (!res.ok) {
          throw new Error(
            `関連投稿の取得に失敗しました: [${res.status}] ${res.statusText}`,
          );
        }
        const json = await res.json().catch(() => null);
        if (!json?.success) {
          throw new Error(
            json?.error?.message || "関連投稿の取得に失敗しました",
          );
        }

        const groups = Array.isArray(json?.data?.groups)
          ? json.data.groups
          : [];
        const items = groups.flatMap((g) =>
          Array.isArray(g?.items) ? g.items : [],
        );
        return items.map(normalizeId);
      }

      // kind === "latest"
      const isInstagram = platform === "instagram";
      const url = isInstagram
        ? `/api/creators/${creatorId}/latest12`
        : `/api/creators/${creatorId}/recent-posts?limit=50`;

      const res = await apiFetch(url);
      if (!res.ok) {
        throw new Error(
          `直近投稿の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json().catch(() => null);
      if (!json?.success) {
        throw new Error(json?.error?.message || "直近投稿の取得に失敗しました");
      }

      const items = Array.isArray(json?.data?.items) ? json.data.items : [];
      return items.map(normalizeId);
    },
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
  });

  const modalItems = useMemo(() => {
    return Array.isArray(postsQuery.data) ? postsQuery.data : [];
  }, [postsQuery.data]);

  useEffect(() => {
    if (!modalRequest) return;
    if (selectedPost) return;
    if (!Array.isArray(modalItems) || modalItems.length === 0) return;

    const postUrl = modalRequest?.postUrl;
    const matched = postUrl
      ? modalItems.find((it) => String(it?.postUrl || "") === String(postUrl))
      : null;

    setSelectedPost(matched || modalItems[0]);
  }, [modalItems, modalRequest, selectedPost]);

  const normalizedItems = usePostNormalization(modalItems);
  const selectedNormalized = useSelectedPostNormalization(selectedPost);
  const { goPrevModal, goNextModal } = usePostModalNavigation(
    selectedPost,
    setSelectedPost,
    normalizedItems,
  );

  const canNavigate = normalizedItems.length > 1;

  const handleClosePostModal = useCallback(() => {
    setSelectedPost(null);
    setModalRequest(null);
  }, []);

  const showModalLoading = Boolean(
    modalRequest && !selectedPost && postsQuery.isLoading,
  );

  const showModalError = Boolean(
    modalRequest && !selectedPost && postsQuery.error,
  );

  const thumbsMap = thumbnailsByCreatorId || EMPTY_MAP;
  const statsMap = statsByCreatorId || EMPTY_MAP;

  const tableData = useTableData(items, thumbsMap, statsMap);

  // ✅ 追加：直前の非空 tableData を保持して、
  // ソート/再フェッチで items が一瞬空になってもヘッダーが消えないようにする
  const lastNonEmptyTableDataRef = useRef([]);
  useEffect(() => {
    if (Array.isArray(tableData) && tableData.length > 0) {
      lastNonEmptyTableDataRef.current = tableData;
    }
  }, [tableData]);

  const displayTableData = useMemo(() => {
    // isLoading 中に tableData が空になったら、直前の非空データを使う
    if (
      isLoading &&
      (!Array.isArray(tableData) || tableData.length === 0) &&
      Array.isArray(lastNonEmptyTableDataRef.current) &&
      lastNonEmptyTableDataRef.current.length > 0
    ) {
      return lastNonEmptyTableDataRef.current;
    }
    return tableData;
  }, [isLoading, tableData]);

  const { columnWidths, handleResizeStart } = useColumnResize(tableRef);

  // ✅ judgement column is injected ONLY when enabled (keeps /creators unchanged)
  // ✅ baseColumns must be stable: BASE_COLUMNS is defined at file top
  const effectiveColumns = useMemo(() => {
    const base = [...BASE_COLUMNS];

    if (!enableJudgementColumn) {
      if (sortMode !== "server") return base;

      // In server-sort mode, only mapped columns are sortable.
      return base.map((c) => {
        const key = c?.key;
        const sortable = Boolean(COLUMN_KEY_TO_SORT_BASE[String(key || "")]);
        return sortable ? c : { ...c, sortable: false };
      });
    }

    const accountIdx = base.findIndex((c) => c?.key === "accountName");
    if (accountIdx < 0) {
      const withJudgement = [JUDGEMENT_COLUMN, ...base];
      if (sortMode !== "server") return withJudgement;
      return withJudgement.map((c) => {
        if (c?.sortable === false) return c;
        const key = c?.key;
        const sortable = Boolean(COLUMN_KEY_TO_SORT_BASE[String(key || "")]);
        return sortable ? c : { ...c, sortable: false };
      });
    }

    // insert between accountName and biography (spec)
    base.splice(accountIdx + 1, 0, JUDGEMENT_COLUMN);

    if (sortMode !== "server") return base;

    return base.map((c) => {
      if (c?.sortable === false) return c;
      const key = c?.key;
      const sortable = Boolean(COLUMN_KEY_TO_SORT_BASE[String(key || "")]);
      return sortable ? c : { ...c, sortable: false };
    });
  }, [enableJudgementColumn, sortMode]);

  useEffect(() => {
    if (selectedRows.length > 0) {
      setHeaderKey((prev) => prev + 1);
    }
  }, [selectedRows, setHeaderKey]);

  const handleProfileClick = (row) => {
    const r = row && typeof row === "object" ? row : null;
    const creator = r?._creatorRaw || null;
    if (!creator) return;
    onRowClick(creator);
  };

  const handleLabelSubmit = (labels) => {
    setSelectedLabels(labels);
    setShowLabelModal(false);
  };

  const handleProjectSubmit = (projects) => {
    setSelectedProjects(projects);
    setShowProjectModal(false);
  };

  const handleClearSelection = () => {
    setSelectedRows([]);
  };

  const handleToggleSelect = (id, checked) => {
    if (checked) {
      setSelectedRows([...selectedRows, id]);
    } else {
      setSelectedRows(selectedRows.filter((rowId) => rowId !== id));
    }
  };

  const handleSelectAll = (checked) => {
    setSelectedRows(checked ? displayTableData.map((r) => r.id) : []);
  };

  const renderRow = useCallback(
    (row) => {
      return (
        <TableRow
          key={row.id}
          row={row}
          columns={effectiveColumns}
          columnWidths={columnWidths}
          numericColumns={numericColumns}
          selectedRows={selectedRows}
          thumbsMap={thumbsMap}
          isThumbnailsLoading={isThumbnailsLoading}
          thumbnailsError={thumbnailsError}
          statsMap={statsMap}
          isStatsLoading={isStatsLoading}
          statsError={statsError}
          highlightedCreatorId={highlightedCreatorId}
          onToggleSelect={handleToggleSelect}
          onProfileClick={handleProfileClick}
          // ✅ NEW
          onChangeJudgement={onChangeJudgement}
          getJudgementValue={getJudgementValue}
          showSelection={showSelection}
          // ✅ NEW
          onOpenPostModal={handleOpenPostModal}
        />
      );
    },
    [
      columnWidths,
      effectiveColumns,
      getJudgementValue,
      handleProfileClick,
      handleToggleSelect,
      highlightedCreatorId,
      isStatsLoading,
      isThumbnailsLoading,
      onChangeJudgement,
      selectedRows,
      showSelection,
      statsError,
      statsMap,
      thumbsMap,
      thumbnailsError,
      isThumbnailsLoading,
      thumbnailsError,
      statsByCreatorId,
      isStatsLoading,
      statsError,
      handleOpenPostModal,
    ],
  );

  return (
    <div className={surfaceClassName}>
      {showActionPanel && selectedRows.length > 0 ? (
        <ActionPanel
          selectedCount={selectedRows.length}
          onClearSelection={handleClearSelection}
          onShowDmSender={() => setShowDmSender(true)}
          onShowLabelModal={() => setShowLabelModal(true)}
          onShowProjectModal={() => setShowProjectModal(true)}
          onShowDeleteModal={() => setShowDeleteModal(true)}
        />
      ) : null}

      {/* Controls/Header section (empty for now, future expansion) */}
      <div className="flex-shrink-0" />

      {/* Scroll container section (NO padding, NO bg color) */}
      <div className="flex-1 min-h-0 overflow-auto relative">
        {error && (!displayTableData || displayTableData.length === 0) ? (
          <div className="flex items-center justify-center h-full text-sm text-red-600 px-4">
            {(error && error.message) || "取得に失敗しました"}
          </div>
        ) : sortMode === "server" ? (
          <ServerSortedTable
            tableRef={tableRef}
            effectiveColumns={effectiveColumns}
            columnWidths={columnWidths}
            numericColumns={numericColumns}
            selectedRows={selectedRows}
            tableData={displayTableData}
            sort={sort}
            onSortChange={onSortChange}
            onSelectAll={handleSelectAll}
            onResizeStart={handleResizeStart}
            renderRow={renderRow}
            showSelection={showSelection}
          />
        ) : (
          <ClientSortedTable
            tableRef={tableRef}
            effectiveColumns={effectiveColumns}
            columnWidths={columnWidths}
            numericColumns={numericColumns}
            selectedRows={selectedRows}
            tableData={displayTableData}
            onSelectAll={handleSelectAll}
            onResizeStart={handleResizeStart}
            renderRow={renderRow}
            showSelection={showSelection}
          />
        )}

        {/* ✅ テーブルは残したまま、再ロード中だけオーバーレイ */}
        {isLoading &&
        Array.isArray(displayTableData) &&
        displayTableData.length > 0 ? (
          <div className="absolute inset-0 bg-white/60 flex items-start justify-center pt-6 pointer-events-none">
            <div className="text-sm text-[#6B7280]">読み込み中...</div>
          </div>
        ) : null}
      </div>

      {/* Footer section (Pagination): clear separator + comfortable padding */}
      <div className="flex-shrink-0 border-t border-[#E5E7EB] bg-white px-4 py-3">
        <Pagination
          totalCount={totalCount}
          showingFrom={showingFrom}
          showingTo={showingTo}
          effectivePage={effectivePage}
          totalPages={totalPages}
          onPrevPage={onPrevPage}
          onNextPage={onNextPage}
          className="text-sm text-gray-600"
        />
      </div>

      {showLabelModal && (
        <div className="fixed inset-0 bg-black/40 z-[100002] flex items-center justify-center">
          <LabelPannel
            selectedLabels={selectedLabels}
            onCancel={() => setShowLabelModal(false)}
            onAdd={handleLabelSubmit}
          />
        </div>
      )}
      {showProjectModal && (
        <div className="fixed inset-0 bg-black/40 z-[100002] flex items-center justify-center">
          <ProjectPanel
            selectedProjects={selectedProjects}
            onCancel={() => setShowProjectModal(false)}
            onSubmit={handleProjectSubmit}
          />
        </div>
      )}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/40 z-[100002] flex items-center justify-center">
          <Alert
            count={selectedRows.length}
            message="ユーザー"
            onCancel={() => setShowDeleteModal(false)}
            onRemove={() => {
              setSelectedRows([]);
              setShowDeleteModal(false);
            }}
          />
        </div>
      )}
      {showDmSender && (
        <div className="fixed bottom-4 right-4 z-[100003]">
          <FDmSender />
        </div>
      )}

      {/* ✅ Post modal (same as contents page) */}
      <PostModal
        selectedPost={selectedPost}
        selectedNormalized={selectedNormalized}
        isOwnerLike={false}
        actionLoading={false}
        onClose={handleClosePostModal}
        onPrev={canNavigate ? goPrevModal : undefined}
        onNext={canNavigate ? goNextModal : undefined}
        onTombstone={() => {}}
        onMediaDelete={() => {}}
      />

      {showModalLoading ? (
        <div
          className="fixed inset-0 z-[9998] flex items-center justify-center p-4"
          role="status"
          aria-live="polite"
          onClick={handleClosePostModal}
        >
          <div className="absolute inset-0 bg-black/20" />
          <div
            className="relative rounded-2xl border border-[#D2D2D7] bg-white px-5 py-4 text-sm text-[#1D1D1F] shadow-[0_24px_64px_rgba(15,23,42,0.18)]"
            onClick={(e) => e.stopPropagation()}
          >
            投稿を読み込み中...
          </div>
        </div>
      ) : null}

      {showModalError ? (
        <div
          className="fixed inset-0 z-[9998] flex items-center justify-center p-4"
          onClick={handleClosePostModal}
        >
          <div className="absolute inset-0 bg-black/20" />
          <div
            className="relative max-w-[520px] rounded-2xl border border-red-200 bg-white px-5 py-4 text-sm text-red-700 shadow-[0_24px_64px_rgba(15,23,42,0.18)]"
            onClick={(e) => e.stopPropagation()}
          >
            {(postsQuery.error && postsQuery.error.message) ||
              "投稿の取得に失敗しました"}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function CreatorsListTable({
  items,
  onRowClick,
  thumbnailsByCreatorId,
  isThumbnailsLoading,
  thumbnailsError,
  statsByCreatorId,
  isStatsLoading,
  statsError,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  highlightedCreatorId = null,
  isLoading = false,
  error = null,
  totalCount = 0,
  showingFrom = 0,
  showingTo = 0,
  effectivePage = 1,
  totalPages = 1,
  onPrevPage = () => {},
  onNextPage = () => {},

  // ✅ NEW (defaults keep existing /creators behavior)
  enableJudgementColumn = false,
  showAddButton = true,
  onChangeJudgement,
  getJudgementValue,

  // ✅ NEW: server-sort mode (optional / backward compatible)
  sortMode = "client", // "client" | "server"
  sort = null,
  onSortChange,
  showSelection = true,
  surfaceClassName = "h-full min-h-0 flex flex-col rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] overflow-hidden",
}) {
  const selectedSet = selectedIds instanceof Set ? selectedIds : new Set();
  const selectedRows = useMemo(() => Array.from(selectedSet), [selectedSet]);

  const allIds = useMemo(
    () => (Array.isArray(items) ? items.map((c) => c?.id).filter(Boolean) : []),
    [items],
  );

  const setSelectedRows = useCallback(
    (next) => {
      const nextArr = Array.isArray(next) ? next : [];

      const nextSet = new Set(nextArr);
      const prevSet = new Set(selectedRows);

      if (typeof onToggleSelectAll === "function") {
        if (nextArr.length === 0 && prevSet.size > 0) {
          onToggleSelectAll(allIds, true);
          return;
        }

        if (
          nextArr.length === allIds.length &&
          prevSet.size !== allIds.length
        ) {
          onToggleSelectAll(allIds, false);
          return;
        }
      }

      if (typeof onToggleSelect === "function") {
        for (const id of prevSet) {
          if (!nextSet.has(id)) {
            onToggleSelect(id);
          }
        }
        for (const id of nextSet) {
          if (!prevSet.has(id)) {
            onToggleSelect(id);
          }
        }
      }
    },
    [selectedRows, onToggleSelect, onToggleSelectAll, allIds],
  );

  return (
    <MainComponent
      selectedRows={selectedRows}
      setSelectedRows={setSelectedRows}
      setHeaderKey={() => {}}
      items={items}
      thumbnailsByCreatorId={thumbnailsByCreatorId}
      isThumbnailsLoading={isThumbnailsLoading}
      thumbnailsError={thumbnailsError}
      statsByCreatorId={statsByCreatorId}
      isStatsLoading={isStatsLoading}
      statsError={statsError}
      onRowClick={onRowClick}
      highlightedCreatorId={highlightedCreatorId}
      isLoading={isLoading}
      error={error}
      totalCount={totalCount}
      showingFrom={showingFrom}
      showingTo={showingTo}
      effectivePage={effectivePage}
      totalPages={totalPages}
      onPrevPage={onPrevPage}
      onNextPage={onNextPage}
      // ✅ NEW
      enableJudgementColumn={enableJudgementColumn}
      showAddButton={showAddButton}
      onChangeJudgement={onChangeJudgement}
      getJudgementValue={getJudgementValue}
      // ✅ NEW
      sortMode={sortMode}
      sort={sort}
      onSortChange={onSortChange}
      showSelection={showSelection}
      surfaceClassName={surfaceClassName}
    />
  );
}
