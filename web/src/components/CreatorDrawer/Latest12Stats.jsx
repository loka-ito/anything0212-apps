import {
  formatIntOrDash,
  formatPercentFromRatioOrDash,
  formatDateTimeOrDash,
} from "@/utils/creatorProfileFormatters";

export function Latest12Stats({
  creator,
  statsLoading,
  canShowArchiveCounts,
  latest12Count,
  latest12Stats,
  onRefreshLatest = null,
  refreshPending = false,
  isSharedMode = false,
}) {
  const latestHas = !!creator?.hasLatest12;
  const latestDisplayCount = latestHas
    ? latest12Count > 0
      ? latest12Count
      : 12
    : 0;
  const latestBaseEffective = latestHas && latest12Count > 0;

  const lpAvgLikes = latestBaseEffective
    ? formatIntOrDash(latest12Stats?.avgLikes)
    : "—";
  const lpAvgComments = latestBaseEffective
    ? formatIntOrDash(latest12Stats?.avgComments)
    : "—";
  const lpAvgEng = latestBaseEffective
    ? formatIntOrDash(latest12Stats?.avgEng)
    : "—";
  const lpEngRate = latestBaseEffective
    ? formatPercentFromRatioOrDash(latest12Stats?.engRate)
    : "—";
  const lpAvgViews = latestBaseEffective
    ? formatIntOrDash(latest12Stats?.avgViews)
    : "—";
  const shouldShowRefreshButton =
    !isSharedMode &&
    typeof onRefreshLatest === "function" &&
    !statsLoading &&
    (!latestHas || Number(latest12Count || 0) <= 0);

  return (
    <div>
      <div className="text-xs font-semibold text-[#6E6E73] mb-2">
        直近投稿の統計（Latest12）
      </div>
      <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4 text-xs">
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">投稿数</span>
          <span className="text-[#111827] font-medium">
            {latestHas
              ? statsLoading
                ? "読み込み中…"
                : canShowArchiveCounts
                  ? `${latestDisplayCount}件`
                  : "—"
              : "未取得"}
          </span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均いいね</span>
          <span className="text-[#111827] font-medium">{lpAvgLikes}</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均コメント</span>
          <span className="text-[#111827] font-medium">{lpAvgComments}</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均ENG</span>
          <span className="text-[#111827] font-medium">{lpAvgEng}</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">ENG率</span>
          <span className="text-[#111827] font-medium">{lpEngRate}</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均再生</span>
          <span className="text-[#111827] font-medium">{lpAvgViews}</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">最終取得日時</span>
          <span className="text-[#111827] font-medium">
            {latestHas ? formatDateTimeOrDash(creator.latest12FetchedAt) : "—"}
          </span>
        </div>
        {shouldShowRefreshButton ? (
          <div className="pt-2 mt-2 border-t border-[#F1F3F5]">
            <button
              type="button"
              onClick={onRefreshLatest}
              disabled={refreshPending}
              className={`w-full h-8 rounded-lg text-xs border transition-colors ${
                refreshPending
                  ? "bg-[#F2F2F7] border-[#E5E5EA] text-[#8E8E93] cursor-not-allowed"
                  : "bg-white border-[#D1D1D6] text-[#007AFF] hover:bg-[#F5F9FF]"
              }`}
            >
              {refreshPending ? "取得開始中..." : "最新情報の取得"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
