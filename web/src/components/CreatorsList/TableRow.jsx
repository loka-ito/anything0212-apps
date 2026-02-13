import React from "react";
import { AccountNameCell } from "./AccountNameCell";
import { ThumbnailRail } from "./ThumbnailRail";
import {
  formatInt,
  formatAvgInt,
  formatRatePercent,
  formatFfRatioPercent,
} from "@/utils/creatorFormatters";

const JUDGEMENT_LABELS = {
  unreviewed: "未判定",
  ok: "OK",
  ng: "NG",
  hold: "保留",
};

export function TableRow({
  row,
  columns,
  columnWidths,
  numericColumns,
  selectedRows,
  thumbsMap,
  isThumbnailsLoading,
  thumbnailsError,
  statsMap,
  isStatsLoading,
  statsError,
  highlightedCreatorId,
  onToggleSelect,
  onProfileClick,

  // ✅ NEW (optional)
  onChangeJudgement,
  getJudgementValue,
  showSelection = true,

  // ✅ NEW (optional): open PostModal from thumbnail rails
  onOpenPostModal, // ({ creator, kind: 'latest'|'related', postUrl }) => void
}) {
  // NOTE: accountName 列の sticky left は、チェック列(td)の「列幅」に合わせる。
  // チェック列は w-12 (= 48px) で固定しているため、accountName は left-12 (= 48px)。
  // チェック列の幅(w-12)を変えたら、left-* も同じ幅に追随させること。

  const creator = row?._creatorRaw || {};

  // ✅ NEW: thumbnail click handlers
  const canOpenPostModal = typeof onOpenPostModal === "function";
  const openLatestFromThumb = canOpenPostModal
    ? (thumbItem) => {
        const postUrl = thumbItem?.postUrl;
        if (!postUrl) return;
        onOpenPostModal({ creator, kind: "latest", postUrl });
      }
    : null;

  const openRelatedFromThumb = canOpenPostModal
    ? (thumbItem) => {
        const postUrl = thumbItem?.postUrl;
        if (!postUrl) return;
        onOpenPostModal({ creator, kind: "related", postUrl });
      }
    : null;

  // ✅ NEW: judgement resolver (prefers caller override)
  const resolveJudgement = (r) => {
    if (typeof getJudgementValue === "function") {
      const v = getJudgementValue(r);
      if (typeof v === "string" && v.trim()) return v.trim().toLowerCase();
    }
    const c = r?._creatorRaw || {};
    const raw = c.judgementStatus || c.status || "unreviewed";
    return String(raw || "unreviewed")
      .trim()
      .toLowerCase();
  };

  const currentJudgement = resolveJudgement(row);

  const renderJudgementCell = () => {
    const canEdit = typeof onChangeJudgement === "function";
    const baseClass =
      "inline-flex rounded-full border border-[#D1D5DB] overflow-hidden";

    if (!canEdit) {
      const label = JUDGEMENT_LABELS[currentJudgement] || "未判定";
      return <span className="text-xs text-[#6B7280]">{label}</span>;
    }

    return (
      <div
        className={baseClass}
        onClick={(e) => e.stopPropagation()}
        role="group"
        aria-label="判定"
      >
        {Object.entries(JUDGEMENT_LABELS).map(([key, label]) => {
          const isActive = key === currentJudgement;
          const activeClass = isActive
            ? "bg-[#111827] text-white"
            : "bg-white text-[#6B7280] hover:bg-[#F3F4F6]";

          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                if (key === currentJudgement) return;
                onChangeJudgement(row.id, key);
              }}
              className={`px-2 py-0.5 text-[11px] ${activeClass}`}
              title={label}
            >
              {label}
            </button>
          );
        })}
      </div>
    );
  };

  const platform = String(creator.platform || "").toLowerCase();
  const isInstagram = platform === "instagram";

  const thumbKey = String(creator.id);
  const relatedThumbs = thumbsMap?.[thumbKey]?.related || [];
  const latestThumbs = isInstagram
    ? thumbsMap?.[thumbKey]?.latest12 || []
    : thumbsMap?.[thumbKey]?.recent || [];

  const relatedPlaceholder = isThumbnailsLoading
    ? "読み込み中…"
    : thumbnailsError
      ? "取得失敗"
      : "—";

  const statRow = statsMap?.[thumbKey] || {};
  const relatedStats = statRow.related || {};
  const latestStats = isInstagram
    ? statRow.latest12 || {}
    : statRow.recent || {};

  const relatedPostCount = Number(relatedStats.postCount || 0);
  const latestPostCount = Number(latestStats.postCount || 0);

  // NOTE:
  // - IG: creator.hasLatest12 が false の場合は「未取得」
  // - Non-IG: recent の母数（postCount）で「取得済み」を判定する
  //   （thumb 配列が空でも postCount > 0 なら未取得扱いにしない）
  // ✅ 追加の安全策:
  //   - 統計がまだ読めていない間に「未取得」と誤表示しない
  //   - recent の thumb が先に取れている場合はそれも「取得済み」とみなす
  const nonIgHasThumbs = Array.isArray(latestThumbs) && latestThumbs.length > 0;

  const latestIsObtained = isInstagram
    ? Boolean(creator.hasLatest12)
    : latestPostCount > 0 || nonIgHasThumbs;

  // ✅ Non-IG: recentPostsCount > 0 なら「取得済み」。
  // サムネ配列が空でも「未取得」とは出さない（空欄にする）。
  const obtainedEmptyPlaceholder = isInstagram ? "—" : "";
  const obtainedPlaceholder =
    !isInstagram && latestIsObtained && !nonIgHasThumbs
      ? obtainedEmptyPlaceholder
      : "—";

  const latestPlaceholder = latestIsObtained
    ? isThumbnailsLoading
      ? "読み込み中…"
      : thumbnailsError
        ? "取得失敗"
        : obtainedPlaceholder
    : isStatsLoading
      ? "読み込み中…"
      : "未取得";

  const relatedAvgLikes = formatAvgInt(relatedPostCount, relatedStats.avgLikes);
  const relatedAvgComments = formatAvgInt(
    relatedPostCount,
    relatedStats.avgComments,
  );
  const relatedAvgEng = formatAvgInt(relatedPostCount, relatedStats.avgEng);
  const relatedEngRate = formatRatePercent(
    relatedPostCount,
    relatedStats.engRate,
  );
  const relatedAvgViews = formatAvgInt(relatedPostCount, relatedStats.avgViews);

  const youtubeUnavailable = platform === "youtube";
  const latestAvgLikes =
    youtubeUnavailable && latestPostCount > 0
      ? "取得不可"
      : formatAvgInt(latestPostCount, latestStats.avgLikes);
  const latestAvgComments =
    youtubeUnavailable && latestPostCount > 0
      ? "取得不可"
      : formatAvgInt(latestPostCount, latestStats.avgComments);
  const latestAvgEng =
    youtubeUnavailable && latestPostCount > 0
      ? "取得不可"
      : formatAvgInt(latestPostCount, latestStats.avgEng);
  const latestEngRate =
    youtubeUnavailable && latestPostCount > 0
      ? "取得不可"
      : formatRatePercent(latestPostCount, latestStats.engRate);
  const latestAvgViews = formatAvgInt(latestPostCount, latestStats.avgViews);

  const statsFallback = isStatsLoading
    ? "読み込み中…"
    : statsError
      ? "取得失敗"
      : null;

  const rowBgClass = creator.isArchived ? "bg-[#F7F7F9]" : "";
  const isHighlighted =
    highlightedCreatorId != null &&
    String(creator.id) === String(highlightedCreatorId);
  const highlightClass = isHighlighted
    ? "ring-2 ring-inset ring-[#93C5FD]"
    : "";

  const rowClass =
    `group hover:bg-[#FAFAFB] ${rowBgClass} ${highlightClass}`.trim();

  const renderCellValue = (column) => {
    if (column.key === "judgement") {
      return renderJudgementCell();
    }

    if (column.key === "accountName") {
      return <AccountNameCell row={row} onProfileClick={onProfileClick} />;
    } else if (column.key === "biography") {
      return (
        <div className="text-xs text-[#374151] leading-snug max-h-[54px] overflow-hidden">
          {creator.bio || "—"}
        </div>
      );
    } else if (column.key === "followers") {
      return (
        <span className="text-xs text-[#111827]">
          {formatInt(creator.followersCount)}
        </span>
      );
    } else if (column.key === "following") {
      return (
        <span className="text-xs text-[#111827]">
          {formatInt(creator.followsCount)}
        </span>
      );
    } else if (column.key === "ffRatio") {
      return (
        <span className="text-xs text-[#111827]">
          {formatFfRatioPercent(creator.followersCount, creator.followsCount)}
        </span>
      );
    } else if (column.key === "relatedThumbs") {
      return (
        <ThumbnailRail
          items={relatedThumbs}
          placeholder={relatedPlaceholder}
          onItemClick={openRelatedFromThumb}
        />
      );
    } else if (column.key === "relatedPostCount") {
      return (
        <span className="text-xs text-[#111827]">
          {statsFallback ? statsFallback : formatInt(relatedPostCount)}
        </span>
      );
    } else if (column.key === "relatedAvgLikes") {
      return (
        <span className="text-xs text-[#111827]">
          {statsFallback ? statsFallback : relatedAvgLikes}
        </span>
      );
    } else if (column.key === "relatedAvgComments") {
      return (
        <span className="text-xs text-[#111827]">
          {statsFallback ? statsFallback : relatedAvgComments}
        </span>
      );
    } else if (column.key === "relatedAvgEng") {
      return (
        <span className="text-xs text-[#111827]">
          {statsFallback ? statsFallback : relatedAvgEng}
        </span>
      );
    } else if (column.key === "relatedEngRate") {
      return (
        <span className="text-xs text-[#111827]">
          {statsFallback ? statsFallback : relatedEngRate}
        </span>
      );
    } else if (column.key === "relatedAvgViews") {
      return (
        <span className="text-xs text-[#111827]">
          {statsFallback ? statsFallback : relatedAvgViews}
        </span>
      );
    } else if (column.key === "latestThumbs") {
      return (
        <ThumbnailRail
          items={latestThumbs}
          placeholder={latestPlaceholder}
          onItemClick={openLatestFromThumb}
        />
      );
    } else if (column.key === "latestAvgLikes") {
      return (
        <span className="text-xs text-[#111827]">
          {statsFallback ? statsFallback : latestAvgLikes}
        </span>
      );
    } else if (column.key === "latestAvgComments") {
      return (
        <span className="text-xs text-[#111827]">
          {statsFallback ? statsFallback : latestAvgComments}
        </span>
      );
    } else if (column.key === "latestAvgEng") {
      return (
        <span className="text-xs text-[#111827]">
          {statsFallback ? statsFallback : latestAvgEng}
        </span>
      );
    } else if (column.key === "latestEngRate") {
      return (
        <span className="text-xs text-[#111827]">
          {statsFallback ? statsFallback : latestEngRate}
        </span>
      );
    } else if (column.key === "latestAvgViews") {
      return (
        <span className="text-xs text-[#111827]">
          {statsFallback ? statsFallback : latestAvgViews}
        </span>
      );
    }

    return null;
  };

  return (
    <tr key={row.id} className={rowClass} data-row-id={creator?.id || row.id}>
      {showSelection ? (
        <td className="relative sticky left-0 z-[20] bg-white group-hover:bg-[#FAFAFB] w-12 min-w-12 max-w-12 p-0 [box-shadow:1px_0_0_#fff,2px_0_0_#E5E7EB]">
          <div className="px-4 py-3 h-full flex items-center justify-center">
            <input
              type="checkbox"
              aria-label="行を選択"
              className="rounded-[6px] border-[#C7C7CC] text-[#007AFF]"
              checked={selectedRows.includes(row.id)}
              onChange={(e) => {
                onToggleSelect(row.id, e.target.checked);
              }}
            />
          </div>
        </td>
      ) : null}

      {columns.map((column) => {
        const cellValue = renderCellValue(column);

        const isAccountName = column.key === "accountName";
        const isLatestThumbs = column.key === "latestThumbs";

        // NOTE: overflow-hidden は横スクロール時の欠け/覗き再発の原因になるため、sticky セルでは使わない
        const stickyClass = isAccountName
          ? showSelection
            ? "sticky left-12 z-[10] bg-white group-hover:bg-[#FAFAFB] [box-shadow:1px_0_0_#fff,2px_0_0_#E5E7EB]"
            : "sticky left-0 z-[10] bg-white group-hover:bg-[#FAFAFB] [box-shadow:1px_0_0_#fff,2px_0_0_#E5E7EB]"
          : "";

        const borderRightClass = isAccountName ? "" : "border-r";

        const alignmentClass = numericColumns.includes(column.key)
          ? "text-right"
          : "";

        // ✅ keep existing /creators sizing behavior (only latestThumbs gets 300px by default)
        const width = columnWidths[column.key] || (isLatestThumbs ? 300 : 150);

        return (
          <td
            key={column.key}
            data-column={column.key}
            className={`px-4 py-3 text-[13px] text-[#1D1D1F] truncate ${borderRightClass} border-[#E5E7EB] ${stickyClass} ${alignmentClass}`}
            style={{
              width,
              minWidth: width,
              maxWidth: width,
            }}
          >
            {cellValue}
          </td>
        );
      })}
    </tr>
  );
}
