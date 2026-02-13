import { useEffect, useMemo, useRef, useState } from "react";
import RunCombobox from "@/components/ContentsPage/RunCombobox";

const FILTER_DEFS = [
  { key: "platform", label: "プラットフォーム" },
  { key: "run", label: "RUN" },
];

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
  if (type === "closeA") return "M18 6 6 18";
  if (type === "closeB") return "m6 6 12 12";
  if (type === "trash") return "M3 6h18M9 6V4h6v2m-7 0 1 14h6l1-14";
  if (type === "globe")
    return "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 0c2.5 2.6 4 6.1 4 10s-1.5 7.4-4 10c-2.5-2.6-4-6.1-4-10s1.5-7.4 4-10ZM2 12h20";
  if (type === "hash") return "M5 9h14M4 15h14M10 3 8 21M16 3l-2 18";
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

function getPlatformLabel(value) {
  const platform = String(value || "")
    .trim()
    .toLowerCase();
  if (platform === "instagram") return "Instagram";
  if (platform === "tiktok") return "TikTok";
  if (platform === "youtube") return "YouTube";
  if (platform === "x") return "X";
  return "すべて";
}

function filterSummary(key, platformFilter, runFilter) {
  if (key === "platform") {
    return getPlatformLabel(platformFilter);
  }
  if (key === "run") {
    if (!runFilter || runFilter === "all") return "すべて";
    return `#${runFilter}`;
  }
  return "";
}

function filterIconType(key) {
  if (key === "platform") return "globe";
  if (key === "run") return "hash";
  return "filter";
}

export function FilterControls({
  title = "コンテンツ",
  count = 0,
  platformFilter,
  setPlatformFilter,
  runFilter,
  setRunFilter,
  sortBy,
  setSortBy,
  pageSize,
  setPageSize,
  setPage,
}) {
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

  const addableFilters = useMemo(
    () => FILTER_DEFS.filter((f) => !activeFilters.includes(f.key)),
    [activeFilters],
  );

  useEffect(() => {
    const auto = [];
    if (platformFilter && platformFilter !== "all") auto.push("platform");
    if (runFilter && runFilter !== "all") auto.push("run");

    setActiveFilters((prev) => {
      const next = [...prev];
      auto.forEach((k) => {
        if (!next.includes(k)) next.push(k);
      });
      return next.filter((k) => FILTER_DEFS.some((d) => d.key === k));
    });
  }, [platformFilter, runFilter]);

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
        if (!isInFilterButton && !isInFilterMenu) setShowFilterMenu(false);
      }

      if (editingFilter) {
        const isInActiveChip = activeChipEl?.contains(target);
        const isInEditor = editorEl?.contains(target);
        if (!isInActiveChip && !isInEditor) setEditingFilter(null);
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

  const applyReset = (key) => {
    if (key === "platform") setPlatformFilter("all");
    if (key === "run") setRunFilter("all");
    setPage(1);
  };

  const initDraft = (key) => {
    if (key === "platform") return { platform: platformFilter || "all" };
    if (key === "run") return { run: runFilter || "all" };
    return {};
  };

  const openFilterMenu = () => {
    const rect = filterButtonRef.current?.getBoundingClientRect();
    if (rect) setMenuPos({ left: rect.left, top: rect.bottom + 8 });
    setShowFilterMenu((prev) => !prev);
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
    setActiveFilters((prev) => (prev.includes(key) ? prev : [...prev, key]));
    setShowFilterMenu(false);
  };

  const removeFilter = (key) => {
    applyReset(key);
    setActiveFilters((prev) => prev.filter((k) => k !== key));
    if (editingFilter === key) setEditingFilter(null);
  };

  const applyEditor = () => {
    if (!editingFilter) return;
    if (editingFilter === "platform") {
      setPlatformFilter(String(draft.platform || "all"));
      setPage(1);
    }
    if (editingFilter === "run") {
      setRunFilter(String(draft.run || "all"));
      setPage(1);
    }
    setEditingFilter(null);
  };

  const buttonBase =
    "h-8 px-3 rounded-[10px] border border-[#D2D2D7] bg-white hover:bg-[#F5F5F7] transition-all duration-200 text-sm text-[#6E6E73] inline-flex items-center gap-2";

  const controlBase =
    "h-8 rounded-[10px] border border-[#D2D2D7] bg-white text-[#6E6E73] text-sm px-2 inline-flex items-center gap-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";

  return (
    <div className="relative flex flex-col">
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

          <div className="h-[24px] border-l border-[#E5E5E7] mx-4 my-auto" />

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
        </div>

        <div className="flex items-center gap-2">
          <label className={controlBase}>
            <span className="mr-2">表示件数</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-6 min-w-[58px] bg-transparent text-[#6E6E73] focus:outline-none"
            >
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
            </select>
          </label>

          <label className={controlBase}>
            <span className="mr-2">並び順</span>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="h-6 min-w-[160px] bg-transparent text-[#6E6E73] focus:outline-none"
            >
              <option value="date_desc">新しい投稿日時順</option>
              <option value="likes_desc">いいね数が多い順</option>
              <option value="comments_desc">コメント数が多い順</option>
            </select>
          </label>
        </div>
      </div>

      {activeFilters.length > 0 ? (
        <div className="w-full flex flex-wrap items-start px-10 py-3 bg-[#F5F5F7] border-b border-[#E5E7EB] gap-2">
          {activeFilters.map((key) => {
            const def = FILTER_DEFS.find((x) => x.key === key);
            if (!def) return null;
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
                  <span className="text-[#86868B]">
                    {filterSummary(key, platformFilter, runFilter)}
                  </span>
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
                  className="flex items-center gap-2 w-full px-3 py-2 text-left text-sm hover:bg-[#F5F5F7] rounded-md text-[#4B5563]"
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
              {FILTER_DEFS.find((x) => x.key === editingFilter)?.label || ""}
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

          {editingFilter === "platform" ? (
            <select
              value={String(draft.platform || "all")}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, platform: e.target.value }))
              }
              className="h-9 w-full px-3 rounded-[10px] border border-[#D2D2D7] bg-white text-sm"
            >
              <option value="all">すべてのプラットフォーム</option>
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
              excludeManualRegister
              className="h-9 !w-full text-xs border border-[#D2D2D7] rounded-[10px] px-2 bg-white"
            />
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
              className="h-8 px-4 rounded-[10px] bg-white border border-[#D2D2D7] text-[#6E6E73] text-sm hover:bg-[#F5F5F7]"
            >
              リセット
            </button>
            <button
              type="button"
              onClick={() => setEditingFilter(null)}
              className="h-8 px-4 rounded-[10px] bg-white border border-[#D2D2D7] text-[#6E6E73] text-sm hover:bg-[#F5F5F7]"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={applyEditor}
              className="h-8 px-4 rounded-[10px] bg-[#007AFF] text-white text-sm font-medium hover:bg-[#006BE6]"
            >
              適用
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
