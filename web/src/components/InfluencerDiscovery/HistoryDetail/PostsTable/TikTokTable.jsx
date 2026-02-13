import { useMemo, useRef } from "react";
import { localDateTime } from "@/utils/dateFormatter";
import { useTableSort } from "@/hooks/useTableSort";
import { useColumnResize } from "@/hooks/useColumnResize";

const COLUMNS = [
  { key: "video", label: "動画", width: 260 },
  { key: "postedAt", label: "投稿日時", width: 190 },
  { key: "text", label: "投稿本文", width: 320 },
  { key: "playCount", label: "再生回数", width: 140, align: "right" },
  { key: "diggCount", label: "いいね数", width: 130, align: "right" },
  { key: "commentCount", label: "コメント数", width: 130, align: "right" },
  { key: "shareCount", label: "共有回数", width: 130, align: "right" },
  { key: "collectCount", label: "保存数", width: 120, align: "right" },
  { key: "isSlideshow", label: "スライドショー", width: 150 },
  { key: "isSponsored", label: "スポンサー", width: 130 },
  { key: "mentionText", label: "メンション一覧", width: 220 },
  { key: "hashtagsText", label: "ハッシュタグ", width: 220 },
  { key: "textLanguage", label: "本文言語", width: 130 },
  { key: "input", label: "投稿入力値", width: 220 },
  { key: "authorAvatar", label: "プロフィール画像", width: 160 },
  { key: "authorName", label: "投稿者ユーザー名", width: 200 },
  { key: "authorNickName", label: "ユーザーネーム", width: 220 },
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

export function TikTokTable({ posts }) {
  const rows = useMemo(() => {
    return (posts || []).map((r, idx) => {
      const id = r.id || r.postId || "";
      const coverSrc =
        r.thumbnailUrl || r.displayUrl || r.videoMetaCoverUrl || "";
      const webVideoUrl = r.webVideoUrl || r.postUrl || "";
      const createTime = r.createTime || r.postDate || "";
      const text = r.text || r.postCaption || "";

      const playCount = toNumber(r.playCount);
      const diggCount = toNumber(r.diggCount ?? r.likesCount);
      const commentCount = toNumber(r.commentCount ?? r.commentsCount);
      const shareCount = toNumber(r.shareCount);
      const collectCount = toNumber(r.collectCount);
      const isSlideshow = !!r.isSlideshow;
      const isSponsored = !!r.isSponsored;

      const mentionNames = Array.isArray(r.mentionNames)
        ? r.mentionNames
        : r.mentions
          ? String(r.mentions)
              .split(/[\s,]+/)
              .map((s) => s.replace(/^@/, "").trim())
              .filter(Boolean)
          : [];
      const hashtags = Array.isArray(r.hashtags)
        ? r.hashtags
        : Array.isArray(r.hashtagsArray)
          ? r.hashtagsArray
          : r.hashtags
            ? String(r.hashtags)
                .split(/,\s*/)
                .map((s) => s.replace(/^#/, "").trim())
                .filter(Boolean)
            : [];

      const authorAvatar = r.profileImageUrl || r.authorAvatar || "";
      const authorName = r.authorName || r.ownerUsername || "";
      const authorNickName = r.authorNickName || r.ownerFullName || "";
      const authorProfileUrl =
        r.authorProfileUrl ||
        (authorName ? `https://www.tiktok.com/@${authorName}` : "");

      return {
        id: `${id || "tt"}-${idx}`,
        video: text || id,
        coverSrc,
        webVideoUrl,
        postedAt: createTime ? new Date(createTime).getTime() : 0,
        postedAtLabel: localDateTime(createTime),
        text,
        playCount,
        diggCount,
        commentCount,
        shareCount,
        collectCount,
        isSlideshow: isSlideshow ? 1 : 0,
        isSlideshowLabel: isSlideshow ? "はい" : "いいえ",
        isSponsored: isSponsored ? 1 : 0,
        isSponsoredLabel: isSponsored ? "はい" : "いいえ",
        mentionText: mentionNames.length
          ? mentionNames.map((n) => `@${n}`).join(", ")
          : "-",
        hashtagsText: hashtags.length
          ? hashtags.map((h) => `#${h}`).join(", ")
          : "-",
        textLanguage: r.textLanguage || "",
        input: r.input || "",
        authorAvatar,
        authorName,
        authorNickName,
        authorProfileUrl,
      };
    });
  }, [posts]);

  const sortRows = useMemo(
    () =>
      rows.map((row) => ({
        ...row,
        postedAt: row.postedAt,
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
      className="w-max min-w-[2600px] [border-collapse:separate] [border-spacing:0]"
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

              if (column.key === "video") {
                cell = row.coverSrc ? (
                  <a
                    href={row.webVideoUrl || row.coverSrc}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 group/link"
                  >
                    <div className="w-16 h-16 rounded-md bg-[#F3F4F6] overflow-hidden flex items-center justify-center border border-[#E5E7EB]">
                      <img
                        src={row.coverSrc}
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
              } else if (
                column.key === "playCount" ||
                column.key === "diggCount" ||
                column.key === "commentCount" ||
                column.key === "shareCount" ||
                column.key === "collectCount"
              ) {
                cell = (
                  <span className="text-sm">
                    {toNumber(row[column.key]).toLocaleString()}
                  </span>
                );
              } else if (column.key === "isSlideshow") {
                cell = <span className="text-sm">{row.isSlideshowLabel}</span>;
              } else if (column.key === "isSponsored") {
                cell = <span className="text-sm">{row.isSponsoredLabel}</span>;
              } else if (column.key === "authorAvatar") {
                cell = row.authorAvatar ? (
                  <div className="w-9 h-9 rounded-full overflow-hidden bg-[#F3F4F6] border border-[#E5E7EB]">
                    <img
                      src={row.authorAvatar}
                      alt={row.authorName || "user"}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <span className="text-[#6B7280]">-</span>
                );
              } else if (column.key === "authorName") {
                cell = row.authorName ? (
                  <a
                    href={row.authorProfileUrl || "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#111827] hover:underline"
                  >
                    {row.authorName}
                  </a>
                ) : (
                  "-"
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
