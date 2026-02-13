import { useEffect, useMemo, useRef, useState } from "react";
import RunCombobox from "@/components/ContentsPage/RunCombobox";

function buildNextLabels(selected, toggled) {
  const next = Array.isArray(selected) ? [...selected] : [];
  const idx = next.indexOf(toggled);
  if (idx >= 0) {
    next.splice(idx, 1);
  } else {
    next.push(toggled);
  }
  return next;
}

export function FilterControls({
  searchInput,
  onChangeSearch,
  platformFilter,
  onChangePlatform,
  archiveFilter,
  onChangeArchiveFilter,
  pageSize,
  onChangePageSize,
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
  showPlatformFilter = true,
  showArchiveFilter = true,
  showLabelsFilter = true,
  showListFilter = true,
  showRunFilter = false,
  showPageSize = true,
}) {
  const rootRef = useRef(null);

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);

  const selectedLabelCount = Array.isArray(labelsSelected)
    ? labelsSelected.length
    : 0;

  const listSelectValue = listIdSelected ? String(listIdSelected) : "";

  const labelsButtonText = useMemo(() => {
    if (isLabelsLoading) return "ラベル: 読込中";
    if (selectedLabelCount > 0) return `ラベル: ${selectedLabelCount}件`;
    return "ラベル: すべて";
  }, [isLabelsLoading, selectedLabelCount]);

  const listSelectPlaceholder = useMemo(() => {
    return isListsLoading ? "リスト: 読込中" : "リスト: すべて";
  }, [isListsLoading]);

  const hasAdvancedFilters = Boolean(
    showLabelsFilter || showListFilter || showPageSize,
  );

  const advancedActiveCount =
    (showLabelsFilter && selectedLabelCount > 0 ? 1 : 0) +
    (showListFilter && listSelectValue ? 1 : 0);

  const listNameMap = useMemo(() => {
    const map = new Map();
    (listsOptions || []).forEach((l) => {
      const idStr = l?.id != null ? String(l.id) : "";
      if (!idStr) return;
      map.set(idStr, l?.name ? String(l.name) : "(no name)");
    });
    return map;
  }, [listsOptions]);

  const activeChips = useMemo(() => {
    const chips = [];

    if (showLabelsFilter && selectedLabelCount > 0) {
      chips.push({
        key: "labels",
        label: `ラベル: ${selectedLabelCount}件`,
        onClear: () => onChangeLabelsSelected?.([]),
      });
    }

    if (showListFilter && listSelectValue) {
      chips.push({
        key: "list",
        label: `リスト: ${listNameMap.get(listSelectValue) || listSelectValue}`,
        onClear: () => onChangeListIdSelected?.(""),
      });
    }

    if (showRunFilter && runIdSelected && runIdSelected !== "all") {
      chips.push({
        key: "run",
        label: `RUN: #${runIdSelected}`,
        onClear: () => onChangeRunIdSelected?.("all"),
      });
    }

    return chips;
  }, [
    showLabelsFilter,
    selectedLabelCount,
    onChangeLabelsSelected,
    showListFilter,
    listSelectValue,
    listNameMap,
    onChangeListIdSelected,
    showRunFilter,
    runIdSelected,
    onChangeRunIdSelected,
  ]);

  useEffect(() => {
    if (!advancedOpen) {
      setLabelsOpen(false);
    }
  }, [advancedOpen]);

  useEffect(() => {
    if (!advancedOpen && !labelsOpen) return;

    const handleMouseDown = (e) => {
      const root = rootRef.current;
      if (!root) return;
      if (root.contains(e.target)) return;
      setAdvancedOpen(false);
      setLabelsOpen(false);
    };

    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      setAdvancedOpen(false);
      setLabelsOpen(false);
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [advancedOpen, labelsOpen]);

  const handleClearAdvancedFilters = () => {
    if (showLabelsFilter) onChangeLabelsSelected?.([]);
    if (showListFilter) onChangeListIdSelected?.("");
  };

  return (
    <div className="relative" ref={rootRef}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[220px] md:min-w-[260px]">
          <input
            type="text"
            value={searchInput}
            onChange={onChangeSearch}
            placeholder="検索"
            aria-label="検索（ユーザー名 / 氏名 / バイオ）"
            className="w-full h-9 px-3 text-sm leading-[34px] border border-[#E5E7EB] rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-[#2563EB] focus:border-[#2563EB]"
          />
        </div>

        {showPlatformFilter ? (
          <select
            value={platformFilter}
            onChange={(e) => onChangePlatform(e.target.value)}
            aria-label="プラットフォーム"
            className="h-9 px-3 text-sm leading-[34px] border border-[#E5E7EB] rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-[#2563EB] focus:border-[#2563EB] min-w-[140px]"
          >
            <option value="all">全プラットフォーム</option>
            <option value="instagram">Instagram</option>
            <option value="tiktok">TikTok</option>
            <option value="youtube">YouTube</option>
            <option value="x">X (旧Twitter)</option>
          </select>
        ) : null}

        {showRunFilter && typeof onChangeRunIdSelected === "function" ? (
          <div className="inline-flex items-center gap-2 text-xs text-[#374151] shrink-0">
            <span className="whitespace-nowrap">RUN</span>
            <RunCombobox
              value={runIdSelected}
              onChange={onChangeRunIdSelected}
              className="h-9 !w-[220px] sm:!w-[260px] text-xs border border-[#E5E7EB] rounded-md px-2 bg-white"
            />
          </div>
        ) : null}

        {showArchiveFilter ? (
          <select
            value={archiveFilter}
            onChange={(e) => onChangeArchiveFilter(e.target.value)}
            aria-label="表示対象"
            className="h-9 px-3 text-sm leading-[34px] border border-[#E5E7EB] rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-[#2563EB] focus:border-[#2563EB] min-w-[140px]"
          >
            <option value="active">アクティブ</option>
            <option value="archived">アーカイブ</option>
            <option value="all">すべて</option>
          </select>
        ) : null}

        {hasAdvancedFilters ? (
          <button
            type="button"
            onClick={() => setAdvancedOpen((prev) => !prev)}
            aria-label="詳細フィルター"
            className={`h-9 px-3 text-sm border rounded-md bg-white hover:bg-[#F9FAFB] flex items-center gap-2 ${
              advancedOpen
                ? "border-[#C7D2FE] text-[#3730A3] bg-[#EEF2FF]"
                : "border-[#E5E7EB] text-[#111827]"
            }`}
          >
            フィルター
            {advancedActiveCount > 0 ? (
              <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-[#111827] text-white">
                {advancedActiveCount}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>

      {activeChips.length > 0 ? (
        <div className="mt-2 flex items-center gap-2 overflow-x-auto pb-1">
          {activeChips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex shrink-0 items-center gap-2 px-2.5 py-1 rounded-full border border-[#E5E7EB] bg-white text-xs text-[#111827]"
            >
              {chip.label}
              <button
                type="button"
                onClick={chip.onClear}
                className="text-[#6B7280] hover:text-[#111827]"
                aria-label={`${chip.label} を解除`}
              >
                ×
              </button>
            </span>
          ))}

          {advancedActiveCount > 0 ? (
            <button
              type="button"
              onClick={handleClearAdvancedFilters}
              className="h-7 shrink-0 px-2 text-xs text-[#2563EB] hover:underline"
            >
              フィルター解除
            </button>
          ) : null}
        </div>
      ) : null}

      {hasAdvancedFilters && advancedOpen ? (
        <div className="absolute left-0 right-0 top-full z-[120] mt-2 sm:left-auto sm:right-0">
          <div className="w-full rounded-xl border border-[#E5E7EB] bg-white shadow-xl p-3 sm:w-[560px]">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-[#111827]">
                詳細フィルター
              </div>
              <button
                type="button"
                onClick={() => {
                  setAdvancedOpen(false);
                  setLabelsOpen(false);
                }}
                className="h-7 px-2 text-xs text-[#6B7280] hover:text-[#111827]"
              >
                閉じる
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {showLabelsFilter &&
              typeof onChangeLabelsSelected === "function" ? (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setLabelsOpen((prev) => !prev)}
                    aria-label="ラベルフィルター"
                    className="h-9 w-full px-3 text-sm border border-[#E5E7EB] rounded-md bg-white hover:bg-[#F9FAFB] text-left"
                  >
                    {labelsButtonText}
                  </button>

                  {labelsOpen ? (
                    <div className="absolute left-0 top-full mt-2 w-full min-w-[240px] bg-white border border-[#E5E7EB] rounded-md shadow-lg p-2 z-[130]">
                      <div className="text-xs text-[#6B7280] px-2 py-1">
                        複数選択可（OR）
                      </div>

                      {isLabelsLoading ? (
                        <div className="px-2 py-2 text-sm text-[#6B7280]">
                          読み込み中...
                        </div>
                      ) : labelsOptions.length === 0 ? (
                        <div className="px-2 py-2 text-sm text-[#6B7280]">
                          ラベルがありません
                        </div>
                      ) : (
                        <div className="max-h-[240px] overflow-auto">
                          {labelsOptions.map((label) => {
                            const checked = Array.isArray(labelsSelected)
                              ? labelsSelected.includes(label)
                              : false;

                            return (
                              <label
                                key={label}
                                className="flex items-center gap-2 px-2 py-1 text-sm hover:bg-[#F9FAFB] rounded cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    const next = buildNextLabels(
                                      labelsSelected,
                                      label,
                                    );
                                    onChangeLabelsSelected(next);
                                  }}
                                />
                                <span className="text-[#111827]">{label}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      <div className="pt-2 px-2">
                        <button
                          type="button"
                          onClick={() => {
                            onChangeLabelsSelected([]);
                            setLabelsOpen(false);
                          }}
                          className="text-xs text-[#2563EB] hover:underline"
                        >
                          クリア
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {showListFilter &&
              typeof onChangeListIdSelected === "function" ? (
                <select
                  value={listSelectValue}
                  onChange={(e) => onChangeListIdSelected(e.target.value)}
                  aria-label="リスト"
                  className="h-9 px-3 text-sm leading-[34px] border border-[#E5E7EB] rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-[#2563EB] focus:border-[#2563EB]"
                >
                  <option value="">{listSelectPlaceholder}</option>
                  {(listsOptions || []).map((l) => {
                    const idStr = l?.id != null ? String(l.id) : "";
                    const nameStr = l?.name ? String(l.name) : "(no name)";
                    if (!idStr) return null;
                    return (
                      <option key={idStr} value={idStr}>
                        {nameStr}
                      </option>
                    );
                  })}
                </select>
              ) : null}

              {showPageSize ? (
                <select
                  value={String(pageSize)}
                  onChange={(e) => onChangePageSize(e.target.value)}
                  aria-label="表示件数"
                  className="h-9 px-3 text-sm leading-[34px] border border-[#E5E7EB] rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-[#2563EB] focus:border-[#2563EB]"
                >
                  <option value="50">50</option>
                  <option value="100">100</option>
                  <option value="200">200</option>
                </select>
              ) : null}
            </div>

            {advancedActiveCount > 0 ? (
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleClearAdvancedFilters}
                  className="h-7 px-2 text-xs text-[#2563EB] hover:underline"
                >
                  フィルター解除
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
