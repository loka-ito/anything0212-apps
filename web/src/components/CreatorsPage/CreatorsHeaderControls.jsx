import { useEffect, useMemo, useRef, useState } from "react";
import RunCombobox from "@/components/ContentsPage/RunCombobox";

const BASE_FILTER_DEFS = [
  { key: "keyword", label: "クリエイター" },
  { key: "platform", label: "プラットフォーム" },
  { key: "run", label: "RUN" },
  { key: "labels", label: "ラベル" },
  { key: "list", label: "リスト" },
  { key: "archive", label: "ステータス" },
];

const NUMERIC_RANGE_FILTER_DEFS = [
  { key: "followersCount", label: "フォロワー" },
  { key: "followsCount", label: "フォロー" },
  { key: "ffRatio", label: "FF比" },
  { key: "recentPostCount", label: "直近投稿数" },
  { key: "avgLikesRecent", label: "平均いいね（直近）" },
  { key: "avgCommentsRecent", label: "平均コメント（直近）" },
  { key: "avgEngRecent", label: "平均ENG（直近）" },
  { key: "engRateRecent", label: "ENG率（直近）" },
  { key: "avgViewsRecent", label: "平均再生（直近）" },
  { key: "relatedPostCount", label: "関連投稿数" },
  { key: "avgLikesRelated", label: "平均いいね（関連）" },
  { key: "avgCommentsRelated", label: "平均コメント（関連）" },
  { key: "avgEngRelated", label: "平均ENG（関連）" },
  { key: "engRateRelated", label: "ENG率（関連）" },
  { key: "avgViewsRelated", label: "平均再生（関連）" },
];

const FILTER_DEFS = [...BASE_FILTER_DEFS, ...NUMERIC_RANGE_FILTER_DEFS];
const NUMERIC_RANGE_FILTER_KEY_SET = new Set(
  NUMERIC_RANGE_FILTER_DEFS.map((x) => x.key),
);
const FILTER_LABEL_MAP = new Map(FILTER_DEFS.map((x) => [x.key, x.label]));

function formatCount(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num < 0) return "0";
  return num.toLocaleString("ja-JP");
}

function iconPath(type) {
  if (type === "filter") return "M22 3H2l8 9v7l4 2v-9z";
  if (type === "eye")
    return "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10-3a3 3 0 1 0 .001 6.001A3 3 0 0 0 12 9Z";
  if (type === "chevron") return "m6 9 6 6 6-6";
  if (type === "search")
    return "m21 21-4.35-4.35M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z";
  if (type === "globe")
    return "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 0c2.5 2.6 4 6.1 4 10s-1.5 7.4-4 10c-2.5-2.6-4-6.1-4-10s1.5-7.4 4-10ZM2 12h20";
  if (type === "hash") return "M5 9h14M4 15h14M10 3 8 21M16 3l-2 18";
  if (type === "tag") return "M20 12l-8 8-9-9V4h7l10 8Z";
  if (type === "list")
    return "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01";
  if (type === "status") return "M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0";
  if (type === "users")
    return "M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M16 3.13a4 4 0 0 1 0 7.75M23 21v-2a4 4 0 0 0-3-3.87M9 7a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z";
  if (type === "userPlus")
    return "M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M8.5 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm10.5 8v-6M16 16h6";
  if (type === "percent") return "M19 5 5 19M7 7h.01M17 17h.01";
  if (type === "posts")
    return "M14 2H6a2 2 0 0 0-2 2v16l6-3 6 3V4a2 2 0 0 0-2-2Zm-6 7h4M8 11h4";
  if (type === "heart")
    return "M12 21s-7-4.35-9-8.5C1.2 9.2 3.2 6 6.5 6c2 0 3.2 1 5.5 3.5C14.3 7 15.5 6 17.5 6 20.8 6 22.8 9.2 21 12.5 19 16.65 12 21 12 21Z";
  if (type === "message")
    return "M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z";
  if (type === "zap") return "M13 2 3 14h7l-1 8 10-12h-7l1-8Z";
  if (type === "gauge") return "M3 13a9 9 0 1 1 18 0M12 13l4-4";
  if (type === "play") return "M8 5v14l11-7-11-7Z";
  if (type === "link")
    return "M10 13a5 5 0 0 1 0-7l1.5-1.5a5 5 0 1 1 7 7L17 13M14 11a5 5 0 0 1 0 7L12.5 19.5a5 5 0 1 1-7-7L7 11";
  if (type === "closeA") return "M18 6 6 18";
  if (type === "closeB") return "m6 6 12 12";
  if (type === "userA") return "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z";
  if (type === "userB") return "M4 20c1.7-3.4 4.4-5 8-5s6.3 1.6 8 5";
  if (type === "trash") return "M3 6h18M9 6V4h6v2m-7 0 1 14h6l1-14";
  return "";
}

function SvgIcon({
  type,
  className = "",
  strokeWidth = 2,
  viewBox = "0 0 24 24",
}) {
  if (type === "close") {
    return (
      <svg
        viewBox={viewBox}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d={iconPath("closeA")} />
        <path d={iconPath("closeB")} />
      </svg>
    );
  }
  if (type === "user") {
    return (
      <svg
        viewBox={viewBox}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d={iconPath("userA")} />
        <path d={iconPath("userB")} />
      </svg>
    );
  }
  return (
    <svg
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={iconPath(type)} />
    </svg>
  );
}

function buildNextLabels(selected, toggled) {
  const next = Array.isArray(selected) ? [...selected] : [];
  const idx = next.indexOf(toggled);
  if (idx >= 0) next.splice(idx, 1);
  else next.push(toggled);
  return next;
}

function isNumericRangeFilter(key) {
  return NUMERIC_RANGE_FILTER_KEY_SET.has(String(key || ""));
}

function normalizeNumericDraftValue(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const n = Number(s);
  if (!Number.isFinite(n)) return "";
  return String(n);
}

function getNumericRangeSummary(range) {
  const min = normalizeNumericDraftValue(range?.min);
  const max = normalizeNumericDraftValue(range?.max);
  if (min && max) return `${min} - ${max}`;
  if (min) return `>= ${min}`;
  if (max) return `<= ${max}`;
  return "未設定";
}

function normalizePlatformValue(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function getPlatformLabel(value) {
  const v = normalizePlatformValue(value);
  if (v === "instagram") return "Instagram";
  if (v === "tiktok") return "TikTok";
  if (v === "youtube") return "YouTube";
  if (v === "x") return "X";
  if (!v || v === "all") return "すべて";
  return String(value || "すべて");
}

function getArchiveLabel(value) {
  const v = String(value || "")
    .trim()
    .toLowerCase();
  if (v === "active") return "アクティブ";
  if (v === "archived") return "アーカイブ";
  if (v === "all") return "すべて";
  return String(value || "アクティブ");
}

function filterIconType(key) {
  if (key === "keyword") return "search";
  if (key === "platform") return "globe";
  if (key === "run") return "hash";
  if (key === "labels") return "tag";
  if (key === "list") return "list";
  if (key === "archive") return "status";
  if (key === "followersCount") return "users";
  if (key === "followsCount") return "userPlus";
  if (key === "ffRatio") return "percent";
  if (key === "recentPostCount") return "posts";
  if (key === "avgLikesRecent") return "heart";
  if (key === "avgCommentsRecent") return "message";
  if (key === "avgEngRecent") return "zap";
  if (key === "engRateRecent") return "gauge";
  if (key === "avgViewsRecent") return "play";
  if (key === "relatedPostCount") return "link";
  if (key === "avgLikesRelated") return "heart";
  if (key === "avgCommentsRelated") return "message";
  if (key === "avgEngRelated") return "zap";
  if (key === "engRateRelated") return "gauge";
  if (key === "avgViewsRelated") return "play";
  return "user";
}

export function CreatorsHeaderControls({
  title = "クリエイター",
  count = 0,
  searchInput = "",
  onChangeSearch,
  platformFilter = "all",
  onChangePlatform,
  archiveFilter = "active",
  onChangeArchiveFilter,
  labelsSelected = [],
  labelsOptions = [],
  isLabelsLoading = false,
  onChangeLabelsSelected,
  listIdSelected = null,
  listsOptions = [],
  isListsLoading = false,
  onChangeListIdSelected,
  runIdSelected = "all",
  onChangeRunIdSelected,
  numericRangeValues = {},
  onApplyNumericRange,
  onResetNumericRange,
  showPlatformFilter = true,
  showArchiveFilter = true,
  showLabelsFilter = true,
  showListFilter = true,
  showRunFilter = false,
  selectedCount = 0,
  onClearSelection,
  isOwnerLike = false,
  canShowBulkArchiveActions = false,
  canShowBulkRestore = false,
  onBulkRestore,
  onBulkArchive,
  onBulkAddLabels,
  onBulkRemoveLabels,
  onOpenAddToList,
  isBulkPending = false,
  headerActions = null,
}) {
  const rootRef = useRef(null);
  const filterButtonRef = useRef(null);
  const filterMenuRef = useRef(null);
  const editorPanelRef = useRef(null);
  const chipRefs = useRef({});

  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [menuPos, setMenuPos] = useState({ left: 0, top: 0 });
  const [activeFilters, setActiveFilters] = useState([]);
  const [editingFilter, setEditingFilter] = useState(null);
  const [editorPos, setEditorPos] = useState({ left: 0, top: 0 });
  const [draft, setDraft] = useState({});

  const isBulkMode = selectedCount > 0;
  const listValue = listIdSelected ? String(listIdSelected) : "";
  const availableFilters = useMemo(() => {
    const keys = ["keyword"];
    if (showPlatformFilter) keys.push("platform");
    if (showRunFilter) keys.push("run");
    if (showLabelsFilter) keys.push("labels");
    if (showListFilter) keys.push("list");
    if (showArchiveFilter) keys.push("archive");
    NUMERIC_RANGE_FILTER_DEFS.forEach((f) => keys.push(f.key));
    return keys;
  }, [
    showPlatformFilter,
    showRunFilter,
    showLabelsFilter,
    showListFilter,
    showArchiveFilter,
  ]);

  const listNameMap = useMemo(() => {
    const m = new Map();
    (listsOptions || []).forEach((x) => {
      const id = x?.id != null ? String(x.id) : "";
      if (!id) return;
      m.set(id, x?.name ? String(x.name) : "(no name)");
    });
    return m;
  }, [listsOptions]);

  const addableFilters = useMemo(
    () =>
      FILTER_DEFS.filter(
        (f) =>
          availableFilters.includes(f.key) && !activeFilters.includes(f.key),
      ),
    [availableFilters, activeFilters],
  );

  const setSearch = (value) => {
    if (typeof onChangeSearch !== "function") return;
    onChangeSearch({ target: { value } });
  };

  useEffect(() => {
    const auto = [];
    if (String(searchInput || "").trim()) auto.push("keyword");
    if (showPlatformFilter && platformFilter !== "all") auto.push("platform");
    if (showRunFilter && runIdSelected && runIdSelected !== "all")
      auto.push("run");
    if (
      showLabelsFilter &&
      Array.isArray(labelsSelected) &&
      labelsSelected.length > 0
    ) {
      auto.push("labels");
    }
    if (showListFilter && listValue) auto.push("list");
    if (showArchiveFilter && archiveFilter !== "active") auto.push("archive");
    NUMERIC_RANGE_FILTER_DEFS.forEach((f) => {
      const range = numericRangeValues?.[f.key];
      if (!range) return;
      const min = normalizeNumericDraftValue(range.min);
      const max = normalizeNumericDraftValue(range.max);
      if (min || max) auto.push(f.key);
    });

    setActiveFilters((prev) => {
      const keep = prev.filter((k) => availableFilters.includes(k));
      const next = [...keep];
      auto.forEach((k) => {
        if (!next.includes(k)) next.push(k);
      });
      return next;
    });
  }, [
    searchInput,
    showPlatformFilter,
    platformFilter,
    showRunFilter,
    runIdSelected,
    showLabelsFilter,
    labelsSelected,
    showListFilter,
    listValue,
    showArchiveFilter,
    archiveFilter,
    numericRangeValues,
    availableFilters,
  ]);

  useEffect(() => {
    if (!showFilterMenu && !editingFilter) return;

    const onMouseDown = (event) => {
      const target = event.target;
      const filterButtonEl = filterButtonRef.current;
      const filterMenuEl = filterMenuRef.current;
      const editorEl = editorPanelRef.current;
      const activeChipEl = editingFilter
        ? chipRefs.current[editingFilter]
        : null;

      if (showFilterMenu) {
        const isInFilterButton = filterButtonEl?.contains(target);
        const isInFilterMenu = filterMenuEl?.contains(target);
        if (!isInFilterButton && !isInFilterMenu) {
          setShowFilterMenu(false);
        }
      }

      if (editingFilter) {
        const isInActiveChip = activeChipEl?.contains(target);
        const isInEditor = editorEl?.contains(target);
        if (!isInActiveChip && !isInEditor) {
          setEditingFilter(null);
        }
      }
    };
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      setShowFilterMenu(false);
      setEditingFilter(null);
    };

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showFilterMenu, editingFilter]);

  useEffect(() => {
    if (!isBulkMode) return;
    setShowFilterMenu(false);
    setEditingFilter(null);
  }, [isBulkMode]);

  const openFilterMenu = () => {
    const rect = filterButtonRef.current?.getBoundingClientRect();
    if (rect) setMenuPos({ left: rect.left, top: rect.bottom + 8 });
    setShowFilterMenu((prev) => !prev);
  };

  const applyReset = (key) => {
    if (key === "keyword") setSearch("");
    if (key === "platform") onChangePlatform?.("all");
    if (key === "run") onChangeRunIdSelected?.("all");
    if (key === "labels") onChangeLabelsSelected?.([]);
    if (key === "list") onChangeListIdSelected?.("");
    if (key === "archive") onChangeArchiveFilter?.("active");
    if (isNumericRangeFilter(key)) onResetNumericRange?.(key);
  };

  const initDraft = (key) => {
    if (key === "keyword") return { keyword: String(searchInput || "") };
    if (key === "platform") return { platform: platformFilter || "all" };
    if (key === "run") return { run: runIdSelected || "all" };
    if (key === "labels")
      return {
        labels: Array.isArray(labelsSelected) ? [...labelsSelected] : [],
      };
    if (key === "list") return { list: listValue || "" };
    if (key === "archive") return { archive: archiveFilter || "active" };
    if (isNumericRangeFilter(key)) {
      const current = numericRangeValues?.[key] || {};
      return {
        min: normalizeNumericDraftValue(current.min),
        max: normalizeNumericDraftValue(current.max),
      };
    }
    return {};
  };

  const openEditor = (key) => {
    const chipEl = chipRefs.current[key];
    if (chipEl) {
      const rect = chipEl.getBoundingClientRect();
      setEditorPos({ left: rect.left, top: rect.bottom + 8 });
    } else if (filterButtonRef.current) {
      const rect = filterButtonRef.current.getBoundingClientRect();
      setEditorPos({ left: rect.left, top: rect.bottom + 48 });
    }
    setDraft(initDraft(key));
    setEditingFilter(key);
    setShowFilterMenu(false);
  };

  const addFilter = (key) => {
    if (!availableFilters.includes(key)) return;
    setActiveFilters((prev) => (prev.includes(key) ? prev : [...prev, key]));
    setShowFilterMenu(false);
  };

  const removeFilter = (key) => {
    applyReset(key);
    setActiveFilters((prev) => prev.filter((k) => k !== key));
    if (editingFilter === key) setEditingFilter(null);
  };

  const applyEditor = () => {
    const key = editingFilter;
    if (!key) return;
    if (isNumericRangeFilter(key)) {
      const min = normalizeNumericDraftValue(draft.min);
      const max = normalizeNumericDraftValue(draft.max);
      const minNumber = min ? Number(min) : null;
      const maxNumber = max ? Number(max) : null;
      if (
        minNumber !== null &&
        maxNumber !== null &&
        Number.isFinite(minNumber) &&
        Number.isFinite(maxNumber) &&
        minNumber > maxNumber
      ) {
        return;
      }
      if (!min && !max) {
        onResetNumericRange?.(key);
        setActiveFilters((prev) => prev.filter((k) => k !== key));
        setEditingFilter(null);
        return;
      }
      onApplyNumericRange?.(key, { min, max });
      setEditingFilter(null);
      return;
    }
    if (key === "keyword") setSearch(String(draft.keyword || ""));
    if (key === "platform") onChangePlatform?.(String(draft.platform || "all"));
    if (key === "run") onChangeRunIdSelected?.(String(draft.run || "all"));
    if (key === "labels")
      onChangeLabelsSelected?.(Array.isArray(draft.labels) ? draft.labels : []);
    if (key === "list") onChangeListIdSelected?.(String(draft.list || ""));
    if (key === "archive")
      onChangeArchiveFilter?.(String(draft.archive || "active"));
    setEditingFilter(null);
  };

  const buttonBase =
    "h-8 px-3 rounded-[10px] border border-[#D2D2D7] bg-white hover:bg-[#F5F5F7] transition-all duration-200 text-sm text-[#6E6E73] inline-flex items-center gap-2";

  const bulkBtnBase =
    "h-8 px-3 rounded-[10px] border border-[#D2D2D7] bg-white hover:bg-[#F5F5F7] transition-all duration-200 text-sm text-[#6E6E73] inline-flex items-center";

  const draftMin = normalizeNumericDraftValue(draft.min);
  const draftMax = normalizeNumericDraftValue(draft.max);
  const isRangeDraftInvalid =
    editingFilter &&
    isNumericRangeFilter(editingFilter) &&
    draftMin &&
    draftMax &&
    Number(draftMin) > Number(draftMax);

  const getFilterSummary = (key) => {
    if (isNumericRangeFilter(key)) {
      return getNumericRangeSummary(numericRangeValues?.[key]);
    }
    if (key === "keyword") {
      const value = String(searchInput || "").trim();
      return value || "すべて";
    }
    if (key === "platform") {
      return getPlatformLabel(platformFilter);
    }
    if (key === "run") {
      if (!runIdSelected || runIdSelected === "all") return "すべて";
      return `#${runIdSelected}`;
    }
    if (key === "labels") {
      const count = Array.isArray(labelsSelected) ? labelsSelected.length : 0;
      return count > 0 ? `${count}件` : "すべて";
    }
    if (key === "list") {
      if (!listValue) return "すべて";
      return listNameMap.get(listValue) || listValue;
    }
    if (key === "archive") {
      return getArchiveLabel(archiveFilter);
    }
    return "";
  };

  return (
    <div className="relative flex flex-col" ref={rootRef}>
      <div className="h-[56px] bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80 flex items-center justify-between px-10 border-b border-[#E5E7EB]">
        <div className="flex items-center">
          <div className="flex items-center">
            <span className="text-[#1D1D1F] text-sm font-semibold">
              {title}
            </span>
            <span className="text-[#86868B] text-sm font-medium ml-1">
              ({formatCount(count)})
            </span>
          </div>

          <div className="h-[24px] border-l border-[#E5E7EB] mx-4 my-auto" />

          {isBulkMode ? (
            <div className="flex items-center bg-[#EBF5FF] rounded-lg px-3 py-1.5">
              <span className="text-[#007AFF] text-sm font-medium mr-2">
                {selectedCount}件選択中
              </span>
              <button
                type="button"
                onClick={onClearSelection}
                className="text-[#007AFF] hover:text-[#0056b3]"
                aria-label="選択解除"
              >
                <SvgIcon type="close" className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <>
              <button
                ref={filterButtonRef}
                type="button"
                onClick={openFilterMenu}
                className={buttonBase}
              >
                <SvgIcon type="filter" className="h-[14px] w-[14px]" />
                <span>フィルター</span>
              </button>
              <button type="button" className={`${buttonBase} ml-2`}>
                <SvgIcon type="eye" className="h-[14px] w-[14px]" />
                <span>ビュー</span>
                <SvgIcon type="chevron" className="h-[14px] w-[14px]" />
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isBulkMode ? (
            <>
              <button
                type="button"
                onClick={onClearSelection}
                className={bulkBtnBase}
              >
                選択解除
              </button>
              {isOwnerLike ? (
                <>
                  {canShowBulkArchiveActions ? (
                    canShowBulkRestore ? (
                      <button
                        type="button"
                        onClick={onBulkRestore}
                        disabled={isBulkPending || selectedCount === 0}
                        className={bulkBtnBase}
                      >
                        復元
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onBulkArchive}
                        disabled={isBulkPending || selectedCount === 0}
                        className={bulkBtnBase}
                      >
                        アーカイブ
                      </button>
                    )
                  ) : null}
                  <button
                    type="button"
                    onClick={onBulkAddLabels}
                    disabled={isBulkPending || selectedCount === 0}
                    className={bulkBtnBase}
                  >
                    ラベル追加
                  </button>
                  <button
                    type="button"
                    onClick={onBulkRemoveLabels}
                    disabled={isBulkPending || selectedCount === 0}
                    className={bulkBtnBase}
                  >
                    ラベル削除
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAddToList}
                    disabled={isBulkPending || selectedCount === 0}
                    className={bulkBtnBase}
                  >
                    リスト追加
                  </button>
                </>
              ) : null}
            </>
          ) : (
            headerActions
          )}
        </div>
      </div>

      {activeFilters.length > 0 ? (
        <div className="w-full flex flex-wrap items-start px-10 py-3 bg-[#F5F5F7] border-b border-[#E5E7EB] gap-2">
          {activeFilters.map((key) => {
            const def = FILTER_DEFS.find((x) => x.key === key);
            if (!def) return null;
            const summary = getFilterSummary(key);
            return (
              <div
                key={key}
                ref={(el) => {
                  chipRefs.current[key] = el;
                }}
                className="h-8 px-2 flex items-center rounded-[10px] border border-[#D2D2D7] bg-white"
              >
                <button
                  type="button"
                  onClick={() => openEditor(key)}
                  className="h-8 inline-flex items-center gap-1 text-sm text-[#4B5563]"
                >
                  <SvgIcon
                    type={filterIconType(key)}
                    className="h-[14px] w-[14px] text-[#86868B]"
                  />
                  <span>{def.label}</span>
                  {summary ? (
                    <span className="text-[#86868B]">{summary}</span>
                  ) : null}
                  <SvgIcon
                    type="chevron"
                    className="h-[12px] w-[12px] text-[#86868B]"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => removeFilter(key)}
                  className="h-8 w-6 inline-flex items-center justify-center text-[#86868B]"
                  aria-label={`${def.label}を削除`}
                >
                  <SvgIcon type="close" className="h-[12px] w-[12px]" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {showFilterMenu ? (
        <div
          ref={filterMenuRef}
          className="fixed bg-white shadow-[0_8px_24px_rgba(0,0,0,0.08)] rounded-xl p-2 z-[90] w-64 border border-[#E5E7EB]"
          style={{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }}
        >
          <div className="text-sm font-medium mb-2 text-left px-2">
            フィルター追加
          </div>
          <div className="space-y-1 max-h-[320px] overflow-y-auto">
            {addableFilters.length > 0 ? (
              addableFilters.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className="flex items-center gap-2 w-full px-3 py-2 text-left text-sm hover:bg-gray-100 rounded-md text-[#4B5563]"
                  onClick={() => addFilter(f.key)}
                >
                  <SvgIcon
                    type={filterIconType(f.key)}
                    className="w-[14px] h-[14px] text-[#86868B]"
                  />
                  <span>{f.label}</span>
                </button>
              ))
            ) : (
              <div className="text-sm text-gray-500 py-2 px-3 text-left">
                すべてのフィルターが追加されています
              </div>
            )}
          </div>
        </div>
      ) : null}

      {editingFilter ? (
        <div
          ref={editorPanelRef}
          className="fixed z-[90] bg-white shadow-[0_8px_24px_rgba(0,0,0,0.08)] rounded-xl p-3 w-[360px] border border-[#E5E7EB]"
          style={{ top: `${editorPos.top}px`, left: `${editorPos.left}px` }}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm font-semibold text-[#4B5563]">
              {FILTER_LABEL_MAP.get(editingFilter) || ""}
            </div>
            <button
              type="button"
              onClick={() => removeFilter(editingFilter)}
              className="text-[#86868B] hover:text-[#4B5563]"
              aria-label="フィルター削除"
            >
              <SvgIcon type="trash" className="h-[14px] w-[14px]" />
            </button>
          </div>

          {editingFilter === "keyword" ? (
            <input
              type="text"
              value={String(draft.keyword || "")}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, keyword: e.target.value }))
              }
              placeholder="キーワード"
              className="h-9 w-full px-3 rounded-md bg-[#F5F5F7] text-sm"
            />
          ) : null}

          {editingFilter === "platform" ? (
            <select
              value={String(draft.platform || "all")}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, platform: e.target.value }))
              }
              className="h-9 w-full px-3 rounded-md bg-[#F5F5F7] text-sm"
            >
              <option value="all">すべて</option>
              <option value="instagram">Instagram</option>
              <option value="tiktok">TikTok</option>
              <option value="youtube">YouTube</option>
              <option value="x">X</option>
            </select>
          ) : null}

          {editingFilter === "run" ? (
            <RunCombobox
              value={String(draft.run || "all")}
              onChange={(value) =>
                setDraft((prev) => ({ ...prev, run: value }))
              }
              className="h-9 !w-full text-xs border border-[#E5E7EB] rounded-md px-2 bg-white"
            />
          ) : null}

          {editingFilter === "labels" ? (
            <div className="max-h-[220px] overflow-auto border border-[#E5E7EB] rounded-md p-2">
              {isLabelsLoading ? (
                <div className="px-2 py-2 text-sm text-[#6B7280]">
                  読み込み中...
                </div>
              ) : labelsOptions.length === 0 ? (
                <div className="px-2 py-2 text-sm text-[#6B7280]">
                  ラベルがありません
                </div>
              ) : (
                labelsOptions.map((label) => {
                  const checked = Array.isArray(draft.labels)
                    ? draft.labels.includes(label)
                    : false;
                  return (
                    <label
                      key={label}
                      className="flex items-center gap-2 px-2 py-1 text-sm hover:bg-[#F9FAFB] rounded cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setDraft((prev) => ({
                            ...prev,
                            labels: buildNextLabels(prev.labels, label),
                          }))
                        }
                      />
                      <span>{label}</span>
                    </label>
                  );
                })
              )}
            </div>
          ) : null}

          {editingFilter === "list" ? (
            <select
              value={String(draft.list || "")}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, list: e.target.value }))
              }
              className="h-9 w-full px-3 rounded-md bg-[#F5F5F7] text-sm"
            >
              <option value="">
                {isListsLoading ? "読み込み中..." : "すべて"}
              </option>
              {(listsOptions || []).map((l) => {
                const id = l?.id != null ? String(l.id) : "";
                const name = l?.name ? String(l.name) : "(no name)";
                if (!id) return null;
                return (
                  <option key={id} value={id}>
                    {name}
                  </option>
                );
              })}
            </select>
          ) : null}

          {editingFilter === "archive" ? (
            <select
              value={String(draft.archive || "active")}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, archive: e.target.value }))
              }
              className="h-9 w-full px-3 rounded-md bg-[#F5F5F7] text-sm"
            >
              <option value="active">アクティブ</option>
              <option value="archived">アーカイブ</option>
              <option value="all">すべて</option>
            </select>
          ) : null}

          {editingFilter && isNumericRangeFilter(editingFilter) ? (
            <div>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <input
                  type="number"
                  inputMode="decimal"
                  value={String(draft.min || "")}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, min: e.target.value }))
                  }
                  placeholder="最小"
                  className={`h-9 w-full px-3 rounded-md text-sm border ${
                    isRangeDraftInvalid
                      ? "border-[#EF4444] bg-[#FEF2F2]"
                      : "border-[#E5E7EB] bg-[#F5F5F7]"
                  }`}
                />
                <span className="text-sm text-[#86868B]">-</span>
                <input
                  type="number"
                  inputMode="decimal"
                  value={String(draft.max || "")}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, max: e.target.value }))
                  }
                  placeholder="最大"
                  className={`h-9 w-full px-3 rounded-md text-sm border ${
                    isRangeDraftInvalid
                      ? "border-[#EF4444] bg-[#FEF2F2]"
                      : "border-[#E5E7EB] bg-[#F5F5F7]"
                  }`}
                />
              </div>
              {isRangeDraftInvalid ? (
                <p className="mt-2 text-xs text-[#DC2626]">
                  最小が最大を超えています
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                if (!editingFilter) return;
                applyReset(editingFilter);
                setActiveFilters((prev) =>
                  prev.filter((k) => k !== editingFilter),
                );
                setEditingFilter(null);
              }}
              className="h-8 px-4 rounded-md bg-white border border-[#E5E7EB] text-[#6B7280] text-sm"
            >
              リセット
            </button>
            <button
              type="button"
              onClick={() => setEditingFilter(null)}
              className="h-8 px-4 rounded-md bg-[#F3F4F6] text-[#6B7280] text-sm"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={applyEditor}
              disabled={Boolean(isRangeDraftInvalid)}
              className="h-8 px-4 rounded-md bg-[#3B82F6] disabled:bg-[#93C5FD] disabled:cursor-not-allowed text-white text-sm"
            >
              適用
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
