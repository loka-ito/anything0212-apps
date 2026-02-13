import { useMemo, useRef } from "react";
import { localDateTime } from "@/utils/dateFormatter";
import { useTableSort } from "@/hooks/useTableSort";
import { useColumnResize } from "@/hooks/useColumnResize";

const COLUMNS = [
  { key: "post", label: "投稿", width: 260 },
  { key: "postedAt", label: "投稿日時", width: 190 },
  { key: "text", label: "投稿本文", width: 320 },
  { key: "likes", label: "いいね数", width: 130, align: "right" },
  { key: "retweets", label: "リポスト数", width: 130, align: "right" },
  { key: "replies", label: "返信数", width: 120, align: "right" },
  { key: "quotes", label: "引用数", width: 120, align: "right" },
  {
    key: "impressions",
    label: "インプレッション数",
    width: 160,
    align: "right",
  },
  { key: "hashtagsText", label: "ハッシュタグ", width: 260 },
  { key: "mentionsText", label: "メンション一覧", width: 240 },
  { key: "externalUrlsText", label: "外部リンク", width: 260 },
  { key: "lang", label: "本文言語", width: 140 },
  { key: "input", label: "投稿入力値", width: 220 },
  { key: "authorAvatar", label: "投稿者プロフィール画像", width: 180 },
  { key: "authorDisplay", label: "投稿者名（表示名）", width: 220 },
  { key: "authorHandle", label: "ハンドル名（@あり）", width: 220 },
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

export function XTable({ posts }) {
  const rows = useMemo(() => {
    return (posts || []).map((r, idx) => {
      const id = r.id || r.postId || "";
      const cover = r.videoMetaCoverUrl || r.thumbnailUrl || r.displayUrl || "";
      const postUrl = r.webVideoUrl || r.postUrl || r.url || "";
      const createdAt = r.createTime || r.postDate || "";
      const text = r.fullText || r.text || r.postCaption || "";

      const likes = toNumber(r.diggCount || r.likesCount);
      const retweets = toNumber(
        r.shareCount || r.retweetCount || r.collectCount,
      );
      const replies = toNumber(
        r.commentCount || r.replyCount || r.commentsCount,
      );
      const quotes = toNumber(r.quoteCount || r.quotesCount);
      const impressions = toNumber(r.playCount || r.viewCount);

      const hashtagsArr = Array.isArray(r.hashtags)
        ? r.hashtags
        : Array.isArray(r.hashtagsArray)
          ? r.hashtagsArray
          : [];
      const hashtagsText = hashtagsArr.length
        ? hashtagsArr.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" | ")
        : "-";

      const mentionArr = Array.isArray(r.mentionNames) ? r.mentionNames : [];
      const mentionsText = mentionArr.length ? mentionArr.join(" | ") : "-";

      const externalUrlsArr = Array.isArray(r.externalUrls)
        ? r.externalUrls
        : [];
      const externalUrlsText = externalUrlsArr.length
        ? externalUrlsArr.join(" | ")
        : "-";

      const lang = r.textLanguage || r.lang || "";
      const input = r.input || "";

      const authorAvatar = r.authorAvatar || r.profileImageUrl || "";
      const authorDisplay = r.authorNickName || r.ownerFullName || "";
      const authorHandle = r.authorName || r.ownerUsername || "";
      const authorProfileUrl =
        r.authorProfileUrl ||
        (authorHandle ? `https://x.com/${authorHandle}` : "");

      return {
        id: `${id || "x"}-${idx}`,
        sortPost: text || id || "",
        postUrl,
        cover,
        postedAt: createdAt ? new Date(createdAt).getTime() : 0,
        postedAtLabel: localDateTime(createdAt),
        text,
        likes,
        retweets,
        replies,
        quotes,
        impressions,
        hashtagsText,
        mentionsText,
        externalUrlsText,
        lang,
        input,
        authorAvatar,
        authorDisplay,
        authorHandle,
        authorProfileUrl,
      };
    });
  }, [posts]);

  const sortRows = useMemo(
    () =>
      rows.map((row) => ({
        ...row,
        post: row.sortPost,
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
      className="w-max min-w-[2500px] [border-collapse:separate] [border-spacing:0]"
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

              if (column.key === "post") {
                cell = row.cover ? (
                  <a
                    href={row.postUrl || row.cover}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 group/link"
                  >
                    <div className="w-16 h-16 rounded-md bg-[#F3F4F6] overflow-hidden flex items-center justify-center border border-[#E5E7EB]">
                      <img
                        src={row.cover}
                        alt={row.id}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span className="text-sm text-[#2563EB] group-hover/link:underline truncate max-w-[180px]">
                      リンク
                    </span>
                  </a>
                ) : (
                  <span className="text-[#6B7280]">-</span>
                );
              } else if (column.key === "postedAt") {
                cell = (
                  <span className="text-sm whitespace-nowrap">
                    {row.postedAtLabel}
                  </span>
                );
              } else if (column.key === "text") {
                cell = (
                  <div
                    className="text-sm max-w-[360px] truncate"
                    title={row.text || "-"}
                  >
                    {row.text || "-"}
                  </div>
                );
              } else if (column.key === "authorAvatar") {
                cell = row.authorAvatar ? (
                  <div className="w-9 h-9 rounded-full overflow-hidden bg-[#F3F4F6] border border-[#E5E7EB]">
                    <img
                      src={row.authorAvatar}
                      alt={row.authorHandle || "user"}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <span className="text-[#6B7280]">-</span>
                );
              } else if (column.key === "authorHandle") {
                cell = row.authorHandle ? (
                  <a
                    href={row.authorProfileUrl || "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#111827] hover:underline"
                  >
                    @{row.authorHandle}
                  </a>
                ) : (
                  "-"
                );
              } else if (
                column.key === "likes" ||
                column.key === "retweets" ||
                column.key === "replies" ||
                column.key === "quotes" ||
                column.key === "impressions"
              ) {
                cell = (
                  <span className="text-sm">
                    {toNumber(row[column.key]).toLocaleString()}
                  </span>
                );
              } else {
                const value = row[column.key];
                cell = (
                  <div
                    className="text-sm max-w-[360px] truncate"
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
