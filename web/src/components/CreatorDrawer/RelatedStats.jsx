import {
  formatIntOrDash,
  formatPercentFromRatioOrDash,
  formatDateTimeOrDash,
} from "@/utils/creatorProfileFormatters";

export function RelatedStats({
  statsLoading,
  statsError,
  relatedPostCount,
  relatedStats,
}) {
  const relatedBase = relatedPostCount > 0;

  const relAvgLikes = relatedBase
    ? formatIntOrDash(relatedStats?.avgLikes)
    : "—";
  const relAvgComments = relatedBase
    ? formatIntOrDash(relatedStats?.avgComments)
    : "—";
  const relAvgEng = relatedBase ? formatIntOrDash(relatedStats?.avgEng) : "—";
  const relEngRate = relatedBase
    ? formatPercentFromRatioOrDash(relatedStats?.engRate)
    : "—";
  const relAvgViews = relatedBase
    ? formatIntOrDash(relatedStats?.avgViews)
    : "—";
  const relLatestPostedAt = relatedStats?.latestPostedAt || null;

  return (
    <div>
      <div className="text-xs font-semibold text-[#6E6E73] mb-2">
        関連投稿の統計（Source由来）
      </div>
      <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4 text-xs">
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">関連投稿数</span>
          <span className="text-[#111827] font-medium">
            {statsLoading
              ? "読み込み中…"
              : statsError
                ? "—"
                : formatIntOrDash(relatedPostCount)}
          </span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均いいね</span>
          <span className="text-[#111827] font-medium">{relAvgLikes}</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均コメント</span>
          <span className="text-[#111827] font-medium">{relAvgComments}</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均ENG</span>
          <span className="text-[#111827] font-medium">{relAvgEng}</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">ENG率</span>
          <span className="text-[#111827] font-medium">{relEngRate}</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均再生</span>
          <span className="text-[#111827] font-medium">{relAvgViews}</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">最新投稿日</span>
          <span className="text-[#111827] font-medium">
            {formatDateTimeOrDash(relLatestPostedAt)}
          </span>
        </div>
      </div>
    </div>
  );
}
