// /apps/web/src/components/CreatorsList/TableHeader.jsx
"use client";

import React from "react";

// 🔽 ニュートラル（未ソート）用アイコン
function NeutralSortIcon({ className = "" }) {
  return (
    <svg
      width="10"
      height="14"
      viewBox="0 0 10 14"
      className={`inline-block align-middle ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2 5L5 2L8 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M2 9L5 12L8 9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TableHeader({
  columns,
  columnWidths,
  sortColumn,
  sortDirection,
  numericColumns,
  selectedRows,
  tableData,
  onSort,
  onSelectAll,
  onResizeStart,
  showSelection = true,
}) {
  return (
    <thead className="bg-[#F7F7F9]">
      <tr>
        {showSelection ? (
          <th className="relative sticky top-0 left-0 z-[60] bg-[#F7F7F9] w-12 min-w-12 max-w-12 p-0 border-b border-[#E5E7EB] [box-shadow:1px_0_0_#F7F7F9,2px_0_0_#E5E7EB]">
            <div className="px-4 py-3 h-full flex items-center justify-center">
              <input
                type="checkbox"
                aria-label="すべて選択"
                className="rounded-[6px] border-[#C7C7CC] text-[#007AFF]"
                checked={
                  selectedRows.length === tableData.length &&
                  tableData.length > 0
                }
                onChange={(e) => onSelectAll(e.target.checked)}
              />
            </div>
          </th>
        ) : null}

        {columns.map((column) => {
          const isAccountName = column.key === "accountName";
          const isLatestThumbs = column.key === "latestThumbs";

          const alignmentClass = numericColumns.includes(column.key)
            ? "text-right"
            : "text-left";

          const stickyClass = isAccountName
            ? showSelection
              ? "sticky top-0 left-12 z-[50] bg-[#F7F7F9] [box-shadow:1px_0_0_#F7F7F9,2px_0_0_#E5E7EB]"
              : "sticky top-0 left-0 z-[50] bg-[#F7F7F9] [box-shadow:1px_0_0_#F7F7F9,2px_0_0_#E5E7EB]"
            : "sticky top-0 z-40 bg-[#F7F7F9]";

          const borderRightClass = isAccountName ? "" : "border-r";

          const width =
            columnWidths[column.key] ||
            (isAccountName ? 300 : isLatestThumbs ? 300 : 150);

          // ✅ ソート可否（default: sortable）
          const canSort = column.sortable !== false;

          const handleHeaderClick = () => {
            if (!canSort) return;
            if (typeof onSort !== "function") return;
            onSort(column.key);
          };

          const isActive = canSort && sortColumn === column.key;

          return (
            <th
              key={column.key}
              data-column={column.key}
              className={`relative px-4 py-3 text-xs font-semibold text-[#6E6E73] tracking-normal border-b ${borderRightClass} border-[#E5E7EB] ${stickyClass} ${alignmentClass}`}
              style={{ width, minWidth: width, maxWidth: width }}
            >
              <div
                className={`flex items-center justify-between group ${
                  canSort ? "cursor-pointer" : "cursor-default"
                }`}
                onClick={handleHeaderClick}
              >
                <span className="truncate">{column.label}</span>

                {/* ✅ 右端固定：アイコンスロット（常に同じ幅） */}
                {canSort ? (
                  <span className="ml-2 inline-flex w-5 justify-end">
                    {isActive ? (
                      <i
                        className={`fa-solid ${
                          sortDirection === "asc"
                            ? "fa-arrow-up-short-wide"
                            : "fa-arrow-down-wide-short"
                        } text-[#007AFF]`}
                        aria-hidden="true"
                      />
                    ) : (
                      <NeutralSortIcon className="text-[#C7C7CC] group-hover:text-[#8E8E93] transition-colors" />
                    )}
                  </span>
                ) : null}
              </div>

              {/* 列リサイズハンドル */}
              <div
                className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-[#007AFF] hover:opacity-40"
                onMouseDown={(e) => onResizeStart(e, column.key)}
              />
            </th>
          );
        })}
      </tr>
    </thead>
  );
}
