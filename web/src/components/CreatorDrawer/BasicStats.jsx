import {
  formatIntOrDash,
  formatFfRatioPercent,
} from "@/utils/creatorProfileFormatters";

export function BasicStats({ creator }) {
  const ffRatioLabel = formatFfRatioPercent(
    creator?.followersCount,
    creator?.followsCount,
  );

  return (
    <div>
      <div className="text-xs font-semibold text-[#6E6E73] mb-2">基本数値</div>
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-3">
          <div className="text-[11px] text-[#6E6E73]">フォロワー</div>
          <div className="text-sm font-semibold text-[#1C1C1E]">
            {formatIntOrDash(creator.followersCount)}
          </div>
        </div>
        <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-3">
          <div className="text-[11px] text-[#6E6E73]">フォロー</div>
          <div className="text-sm font-semibold text-[#1C1C1E]">
            {formatIntOrDash(creator.followsCount)}
          </div>
        </div>
        <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-3">
          <div className="text-[11px] text-[#6E6E73]">投稿数</div>
          <div className="text-sm font-semibold text-[#1C1C1E]">
            {formatIntOrDash(creator.postsCount)}
          </div>
        </div>
        <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-3">
          <div className="text-[11px] text-[#6E6E73]">FF比</div>
          <div className="text-sm font-semibold text-[#1C1C1E]">
            {ffRatioLabel}
          </div>
        </div>
      </div>
    </div>
  );
}
