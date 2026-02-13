"use client";

import { useMemo, useRef } from "react";
import { useColumnResize } from "@/hooks/useColumnResize";
import { useTableSort } from "@/hooks/useTableSort";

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

function defaultCellValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

export default function AdminDataTable({
  columns = [],
  rows = [],
  renderCell,
  getRowKey,
  emptyText = "データがありません。",
  className = "",
  overflowMode = "both",
}) {
  const tableRef = useRef(null);
  const { columnWidths, handleResizeStart } = useColumnResize(tableRef);
  const { sortColumn, sortDirection, sortedData, handleSort } =
    useTableSort(rows);

  const numericColumnKeys = useMemo(
    () => new Set(columns.filter((c) => c?.numeric).map((c) => c.key)),
    [columns],
  );

  const wrapperStyle =
    overflowMode === "x-only"
      ? { overflowX: "auto", overflowY: "visible" }
      : { overflow: "auto" };

  return (
    <div
      className={`relative rounded-2xl border border-[#E5E7EB] bg-white ${className}`.trim()}
      style={wrapperStyle}
    >
      <table
        ref={tableRef}
        className="w-full text-sm"
        style={{ borderCollapse: "separate", borderSpacing: 0 }}
      >
        <thead className="bg-[#F7F7F9]">
          <tr>
            {columns.map((column, idx) => {
              const key = String(column?.key || "");
              const label = column?.label || key;
              const width = columnWidths[key] || column?.width || 160;
              const canSort = column?.sortable !== false;
              const isActive = canSort && sortColumn === key;
              const isFirst = idx === 0;
              const isNumeric = numericColumnKeys.has(key);

              const stickyClass = isFirst
                ? "sticky left-0 z-[60] bg-[#F7F7F9] [box-shadow:1px_0_0_#F7F7F9,2px_0_0_#E5E7EB]"
                : "sticky z-40 bg-[#F7F7F9]";

              return (
                <th
                  key={key}
                  data-column={key}
                  className={`relative px-4 py-3 text-xs font-semibold text-[#6E6E73] tracking-normal border-b border-[#E5E7EB] ${
                    isNumeric ? "text-right" : "text-left"
                  } ${stickyClass} ${
                    isFirst ? "" : "border-r border-[#E5E7EB]"
                  }`}
                  style={{ width, minWidth: width, maxWidth: width, top: 0 }}
                >
                  <div
                    className={`flex items-center justify-between gap-2 ${
                      canSort ? "cursor-pointer" : "cursor-default"
                    }`}
                    onClick={() => {
                      if (!canSort) return;
                      handleSort(key);
                    }}
                  >
                    <span className="truncate">{label}</span>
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
                          <NeutralSortIcon className="text-[#C7C7CC]" />
                        )}
                      </span>
                    ) : null}
                  </div>

                  <div
                    className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-[#007AFF] hover:opacity-40"
                    onMouseDown={(e) => handleResizeStart(e, key)}
                  />
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody>
          {sortedData.length === 0 ? (
            <tr>
              <td
                colSpan={Math.max(columns.length, 1)}
                className="px-4 py-10 text-center text-sm text-[#6E6E73]"
              >
                {emptyText}
              </td>
            </tr>
          ) : (
            sortedData.map((row, idx) => {
              const rowKey = getRowKey
                ? getRowKey(row, idx)
                : (row?.id ?? row?.runId ?? row?.workspaceId ?? idx);

              return (
                <tr key={rowKey} className="group hover:bg-[#FAFAFB]">
                  {columns.map((column, colIdx) => {
                    const key = String(column?.key || "");
                    const width = columnWidths[key] || column?.width || 160;
                    const isFirst = colIdx === 0;
                    const isNumeric = numericColumnKeys.has(key);

                    const stickyClass = isFirst
                      ? "sticky left-0 z-[20] bg-white group-hover:bg-[#FAFAFB] [box-shadow:1px_0_0_#fff,2px_0_0_#E5E7EB]"
                      : "";

                    const value = renderCell
                      ? renderCell(row, column, idx)
                      : defaultCellValue(row?.[key]);

                    return (
                      <td
                        key={key}
                        data-column={key}
                        className={`px-4 py-3 text-[13px] text-[#1D1D1F] border-t border-[#E5E7EB] ${
                          isNumeric ? "text-right" : "text-left"
                        } ${stickyClass} ${
                          isFirst ? "" : "border-r border-[#E5E7EB]"
                        }`}
                        style={{ width, minWidth: width, maxWidth: width }}
                      >
                        {value}
                      </td>
                    );
                  })}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
