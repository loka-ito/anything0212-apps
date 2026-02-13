import {
  formatIntOrDash,
  formatDateTimeOrDash,
  formatPercentFromRatioOrDash,
} from "@/utils/creatorProfileFormatters";

export function RecentStats({
  statsLoading,
  recentPostCount,
  recentStats,
  isYouTube,
  onRefreshLatest = null,
  refreshPending = false,
  isSharedMode = false,
}) {
  const recentBase = recentPostCount > 0;

  const recentAvgLikesLabel = isYouTube
    ? "取得不可"
    : recentBase
      ? formatIntOrDash(recentStats?.avgLikes)
      : "—";
  const recentAvgCommentsLabel = isYouTube
    ? "取得不可"
    : recentBase
      ? formatIntOrDash(recentStats?.avgComments)
      : "—";
  const recentAvgEngLabel = isYouTube
    ? "取得不可"
    : recentBase
      ? formatIntOrDash(recentStats?.avgEng)
      : "—";
  const recentEngRateLabel = isYouTube
    ? "取得不可"
    : recentBase
      ? formatPercentFromRatioOrDash(recentStats?.engRate)
      : "—";
  const recentAvgViewsLabel = recentBase
    ? formatIntOrDash(recentStats?.avgViews)
    : "—";
  const recentLatestPostedAt = recentStats?.latestPostedAt || null;
  const shouldShowRefreshButton =
    !isSharedMode &&
    typeof onRefreshLatest === "function" &&
    !statsLoading &&
    Number(recentPostCount || 0) <= 0;

  return (
    <div>
      <div className="text-xs font-semibold text-[#6E6E73] mb-2">
        直近投稿の統計（Recent）
      </div>
      <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4 text-xs">
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">直近投稿数</span>
          <span className="text-[#111827] font-medium">
            {statsLoading ? "読み込み中…" : formatIntOrDash(recentPostCount)}
          </span>
        </div>

        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均再生</span>
          <span className="text-[#111827] font-medium">
            {statsLoading ? "読み込み中…" : recentAvgViewsLabel}
          </span>
        </div>

        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">最新投稿日</span>
          <span className="text-[#111827] font-medium">
            {statsLoading
              ? "読み込み中…"
              : formatDateTimeOrDash(recentLatestPostedAt)}
          </span>
        </div>

        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均いいね</span>
          <span className="text-[#111827] font-medium">
            {statsLoading ? "読み込み中…" : recentAvgLikesLabel}
          </span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均コメント</span>
          <span className="text-[#111827] font-medium">
            {statsLoading ? "読み込み中…" : recentAvgCommentsLabel}
          </span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">平均ENG</span>
          <span className="text-[#111827] font-medium">
            {statsLoading ? "読み込み中…" : recentAvgEngLabel}
          </span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-[#6B7280]">ENG率</span>
          <span className="text-[#111827] font-medium">
            {statsLoading ? "読み込み中…" : recentEngRateLabel}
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
