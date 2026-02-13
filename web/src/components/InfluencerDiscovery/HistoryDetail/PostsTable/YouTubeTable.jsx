import { useMemo, useRef } from "react";
import { localDateTime } from "@/utils/dateFormatter";
import { useTableSort } from "@/hooks/useTableSort";
import { useColumnResize } from "@/hooks/useColumnResize";

const COLUMNS = [
  { key: "video", label: "動画", width: 260 },
  { key: "title", label: "タイトル", width: 320 },
  { key: "channelName", label: "チャンネル名", width: 240 },
  { key: "handleText", label: "ハンドル名（@あり）", width: 220 },
  { key: "postedAt", label: "投稿日時", width: 190 },
  { key: "views", label: "再生回数", width: 140, align: "right" },
  { key: "likes", label: "高評価数", width: 130, align: "right" },
  { key: "comments", label: "コメント数", width: 130, align: "right" },
  { key: "duration", label: "動画時間", width: 140 },
  { key: "hashtagsText", label: "ハッシュタグ", width: 220 },
  { key: "excerpt", label: "投稿本文（説明）", width: 320 },
  { key: "subs", label: "チャンネル登録者数", width: 180, align: "right" },
  { key: "keywordText", label: "検索キーワード", width: 240 },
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

function normalizeHashtags(value) {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map((v) => String(v || "").trim())
      .filter(Boolean)
      .map((v) => v.replace(/^#/, ""));
  }
  return String(value || "")
    .trim()
    .split(/[|,\s]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((v) => v.replace(/^#/, ""));
}

function findCreatorHashtags(creators, handle) {
  if (!Array.isArray(creators) || creators.length === 0) return [];
  const key = String(handle || "")
    .replace(/^@/, "")
    .trim()
    .toLowerCase();
  if (!key) return [];

  const hit = creators.find((c) => {
    const candidates = [
      c?.channelUsername,
      c?.username,
      c?.handle,
      c?.ownerUsername,
      c?.profileHandle,
    ]
      .map((v) =>
        String(v || "")
          .replace(/^@/, "")
          .trim()
          .toLowerCase(),
      )
      .filter(Boolean);
    return candidates.includes(key);
  });
  if (!hit) return [];

  return (
    normalizeHashtags(hit?.hashtagsArray) ||
    normalizeHashtags(hit?.hashtags) ||
    normalizeHashtags(hit?.hashtagsString) ||
    normalizeHashtags(hit?.relatedHashtags) ||
    []
  );
}

export function YouTubeTable({ posts, creators, searchQuery }) {
  const searchQueryText = String(searchQuery || "").trim();

  const rows = useMemo(() => {
    return (posts || []).map((r, idx) => {
      const id = r.id || r.postId || "";
      const thumb = r.thumbnailUrl || r.displayUrl || "";
      const videoUrl = r.url || r.postUrl || "";
      const title = r.title || r.postCaption || "";
      const channelName = r.channelName || r.ownerFullName || "";
      const channelUrl = r.channelUrl || "";
      const handleRaw = r.channelUsername || r.ownerUsername || "";
      const handleText = handleRaw
        ? String(handleRaw).startsWith("@")
          ? String(handleRaw)
          : `@${handleRaw}`
        : "-";

      const date = r.date || r.postDate || "";
      const views = toNumber(r.viewCount ?? r.playCount ?? r.play_count);
      const likes = toNumber(r.likes ?? r.likesCount);
      const comments = toNumber(r.commentsCount ?? r.commentCount);
      const duration = r.duration || "";

      const tagsFromPost = normalizeHashtags(
        r.hashtagsArray ?? r.hashtags ?? r.hashtagsString,
      );
      const tagsFromCreator =
        tagsFromPost.length > 0 ? [] : findCreatorHashtags(creators, handleRaw);
      const hashtagsArr = tagsFromPost.length ? tagsFromPost : tagsFromCreator;
      const hashtagsText = hashtagsArr.length
        ? hashtagsArr
            .map((h) => (String(h).startsWith("#") ? String(h) : `#${h}`))
            .join(" | ")
        : "-";

      const text = r.text || "";
      const excerpt = text
        ? text.length > 150
          ? `${text.slice(0, 150)}…`
          : text
        : "-";
      const subs = toNumber(r.numberOfSubscribers);
      const keyword = searchQueryText || String(r.input || "").trim();
      const keywordText = keyword || "-";

      return {
        id: `${id || "yt"}-${idx}`,
        video: title || id,
        thumb,
        videoUrl,
        title,
        channelName,
        channelUrl,
        handleText,
        postedAt: date ? new Date(date).getTime() : 0,
        postedAtLabel: localDateTime(date),
        views,
        likes,
        comments,
        duration,
        hashtagsText,
        excerpt,
        subs,
        keywordText,
      };
    });
  }, [posts, creators, searchQueryText]);

  const { sortColumn, sortDirection, sortedData, handleSort } =
    useTableSort(rows);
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
            className="group hover:bg-[#F9FAFB] transition-colors align-middle"
          >
            {COLUMNS.map((column, idx) => {
              const width = columnWidths[column.key] || column.width;
              const isSticky = idx === 0;
              const alignClass =
                column.align === "right" ? "text-right" : "text-left";
              let cell = null;

              if (column.key === "video") {
                cell = row.thumb ? (
                  <a
                    href={row.videoUrl || row.thumb}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 group/link"
                  >
                    <div className="w-16 h-16 rounded-md bg-[#F3F4F6] overflow-hidden flex items-center justify-center border border-[#E5E7EB]">
                      <img
                        src={row.thumb}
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
              } else if (column.key === "title") {
                cell = (
                  <div
                    className="text-sm max-w-[360px] truncate"
                    title={row.title || "-"}
                  >
                    {row.title || "-"}
                  </div>
                );
              } else if (column.key === "channelName") {
                cell = row.channelName ? (
                  <a
                    href={row.channelUrl || "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#111827] hover:underline"
                  >
                    {row.channelName}
                  </a>
                ) : (
                  "-"
                );
              } else if (column.key === "postedAt") {
                cell = (
                  <span className="text-sm whitespace-nowrap">
                    {row.postedAtLabel}
                  </span>
                );
              } else if (
                column.key === "views" ||
                column.key === "likes" ||
                column.key === "comments" ||
                column.key === "subs"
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
