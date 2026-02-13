import { useMemo, useRef } from "react";
import { useTableSort } from "@/hooks/useTableSort";
import { useColumnResize } from "@/hooks/useColumnResize";

const COLUMNS = [
  { key: "thumb", label: "サムネイル/URL", width: 260 },
  { key: "author", label: "投稿者", width: 250 },
  { key: "caption", label: "投稿本文", width: 320 },
  { key: "postDate", label: "投稿日", width: 190 },
  { key: "likes", label: "いいね", width: 130, align: "right" },
  { key: "comments", label: "コメント", width: 130, align: "right" },
  { key: "hashtags", label: "ハッシュタグ", width: 220 },
  { key: "mentions", label: "メンション", width: 200 },
  { key: "taggedAccounts", label: "タグ付け", width: 200 },
  { key: "locationName", label: "位置情報", width: 180 },
  { key: "postType", label: "タイプ", width: 150 },
  { key: "postFormat", label: "フォーマット", width: 170 },
  { key: "sponsored", label: "広告", width: 120 },
];

function NeutralSortIcon({ className = "" }) {
  return (
    <svg
      width="14"
      height="18"
      viewBox="0 0 14 18"
      className={`inline-block align-middle ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M7 0L14 7H0L7 0Z" fill="currentColor" />
      <path d="M7 18L0 11H14L7 18Z" fill="currentColor" />
    </svg>
  );
}

function toNumber(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

export function InstagramTable({ posts }) {
  const rows = useMemo(() => {
    return (posts || []).map((result, index) => ({
      id: `${result.postId || "ig"}-${index}`,
      postUrl: result.postUrl || "",
      thumbnailUrl: result.thumbnailUrl || "",
      ownerUsername: result.ownerUsername || "",
      ownerFullName: result.ownerFullName || "",
      profileImageUrl: result.profileImageUrl || "",
      author: `${result.ownerFullName || result.ownerUsername || ""}`,
      caption: result.postCaption || "",
      postDate: result.postDate ? new Date(result.postDate).getTime() : 0,
      postDateLabel: result.postDate
        ? new Date(result.postDate).toLocaleString("ja-JP")
        : "-",
      likes: toNumber(result.likesCount),
      comments: toNumber(result.commentsCount),
      hashtags: result.hashtags || "",
      mentions: result.mentions || "",
      taggedAccounts: result.taggedAccounts || "",
      locationName: result.locationName || "",
      postType: result.postType || "",
      postFormat: result.postFormat || "",
      sponsored: result.isSponsored ? 1 : 0,
      sponsoredLabel: result.isSponsored ? "はい" : "いいえ",
    }));
  }, [posts]);

  const sortRows = useMemo(
    () =>
      rows.map((row) => ({
        ...row,
        thumb: row.author || row.caption || row.id,
      })),
    [rows],
  );

  const { sortColumn, sortDirection, sortedData, handleSort } =
    useTableSort(sortRows);
  const tableRef = useRef(null);
  const { columnWidths, handleResizeStart } = useColumnResize(tableRef);

  return (
    <table
      ref={tableRef}
      className="w-max min-w-[2100px] [border-collapse:separate] [border-spacing:0]"
    >
      <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
        <tr>
          {COLUMNS.map((column, idx) => {
            const width = columnWidths[column.key] || column.width;
            const isSticky = idx === 0;
            const isActive = sortColumn === column.key;
            const alignClass =
              column.align === "right" ? "text-right" : "text-left";
            return (
              <th
                key={column.key}
                data-column={column.key}
                onClick={() => handleSort(column.key)}
                className={`relative px-4 py-3 text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none ${alignClass} ${
                  isSticky
                    ? "sticky left-0 !z-[90] bg-[#F9FAFB] [box-shadow:1px_0_0_0_#E5E7EB]"
                    : ""
                }`}
                style={{ width, minWidth: width, maxWidth: width }}
              >
                <div className="flex items-center justify-between group">
                  <span className="truncate">{column.label}</span>
                  <span className="ml-2 inline-flex w-5 justify-end">
                    {isActive ? (
                      <i
                        className={`fa-solid ${
                          sortDirection === "asc"
                            ? "fa-arrow-up-short-wide"
                            : "fa-arrow-down-wide-short"
                        } text-blue-600`}
                        aria-hidden="true"
                      />
                    ) : (
                      <NeutralSortIcon className="text-gray-300 group-hover:text-gray-400 transition-colors" />
                    )}
                  </span>
                </div>
                <div
                  className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-500 hover:opacity-50"
                  onMouseDown={(e) => handleResizeStart(e, column.key)}
                />
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody className="divide-y divide-[#E5E7EB]">
        {sortedData.map((row) => (
          <tr
            key={row.id}
            className="group hover:bg-[#F9FAFB] transition-colors"
          >
            {COLUMNS.map((column, idx) => {
              const width = columnWidths[column.key] || column.width;
              const isSticky = idx === 0;
              const alignClass =
                column.align === "right" ? "text-right" : "text-left";
              let cell = null;

              if (column.key === "thumb") {
                cell = (
                  <a
                    href={row.postUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 group/link"
                  >
                    <div className="w-16 h-16 rounded-md bg-[#F3F4F6] overflow-hidden flex items-center justify-center border border-[#E5E7EB]">
                      {row.thumbnailUrl ? (
                        <img
                          src={row.thumbnailUrl}
                          alt={row.id}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-[10px] text-[#9CA3AF]">
                          No Image
                        </div>
                      )}
                    </div>
                    <span className="text-sm text-[#2563EB] group-hover/link:underline truncate max-w-[180px]">
                      リンク
                    </span>
                  </a>
                );
              } else if (column.key === "author") {
                cell = (
                  <div className="flex items-center min-w-[200px] gap-3">
                    <div className="w-9 h-9 rounded-full overflow-hidden bg-[#F3F4F6] border border-[#E5E7EB]">
                      {row.profileImageUrl ? (
                        <img
                          src={row.profileImageUrl}
                          alt={row.ownerUsername || "user"}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-[#111827]">
                        {row.ownerFullName || row.ownerUsername || "-"}
                      </span>
                      <span className="text-xs text-[#6B7280]">
                        @{row.ownerUsername || "-"}
                      </span>
                    </div>
                  </div>
                );
              } else if (column.key === "caption") {
                cell = (
                  <div className="text-sm text-[#111827] max-w-[300px] truncate">
                    {row.caption || "-"}
                  </div>
                );
              } else if (column.key === "postDate") {
                cell = (
                  <span className="text-sm whitespace-nowrap">
                    {row.postDateLabel || "-"}
                  </span>
                );
              } else if (column.key === "likes" || column.key === "comments") {
                cell = (
                  <span className="text-sm">
                    {toNumber(row[column.key]).toLocaleString()}
                  </span>
                );
              } else if (column.key === "sponsored") {
                cell = (
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      row.sponsored
                        ? "bg-[#FEF3C7] text-[#92400E]"
                        : "bg-[#E5E7EB] text-[#6B7280]"
                    }`}
                  >
                    {row.sponsoredLabel}
                  </span>
                );
              } else {
                const value = row[column.key];
                cell = (
                  <div
                    className="text-sm text-[#111827] max-w-[220px] truncate"
                    title={String(value || "-")}
                  >
                    {value || "-"}
                  </div>
                );
              }

              return (
                <td
                  key={column.key}
                  data-column={column.key}
                  className={`px-4 py-4 text-sm ${alignClass} ${
                    isSticky
                      ? "sticky left-0 !z-[70] bg-white group-hover:bg-[#F9FAFB] [box-shadow:1px_0_0_0_#E5E7EB]"
                      : ""
                  }`}
                  style={{ width, minWidth: width, maxWidth: width }}
                >
                  {cell}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
