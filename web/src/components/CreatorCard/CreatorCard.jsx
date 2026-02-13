import { ExternalLink } from "lucide-react";

export function CreatorCard({ creator, onClick }) {
  const listCountLabel =
    typeof creator.listCount === "number" ? creator.listCount : null;

  // FF比を安全に数値化
  const ffRatioValue = creator.ffRatio != null ? Number(creator.ffRatio) : null;
  const ffRatioDisplay =
    ffRatioValue !== null && !isNaN(ffRatioValue)
      ? ffRatioValue.toFixed(2)
      : "-";

  return (
    <button
      type="button"
      onClick={() => onClick(creator)}
      className="bg-white border border-[#E5E7EB] shadow-sm p-3 text-left"
    >
      <div className="flex items-center gap-3">
        {creator.profileImageUrl ? (
          <img
            src={creator.profileImageUrl}
            alt={creator.username}
            className="w-10 h-10 rounded-full object-cover"
          />
        ) : (
          <div className="w-10 h-10 rounded-full bg-[#E5E7EB]" />
        )}
        <div className="min-w-0">
          <div className="text-sm font-medium text-[#111827] truncate flex items-center gap-1">
            @{creator.username}
            {creator.isArchived ? (
              <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] bg-[#E5E7EB] text-[#4B5563]">
                Archived
              </span>
            ) : null}
          </div>
          <div className="text-xs text-[#6B7280] truncate">
            {creator.fullName || ""}
          </div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div>
          <div className="text-sm font-semibold text-[#111827]">
            {creator.followersCount?.toLocaleString?.() || 0}
          </div>
          <div className="text-[11px] text-[#6B7280]">フォロワー</div>
        </div>
        <div>
          <div className="text-sm font-semibold text-[#111827]">
            {ffRatioDisplay}
          </div>
          <div className="text-[11px] text-[#6B7280]">FF比</div>
        </div>
        <div>
          <div className="text-sm font-semibold text-[#111827]">
            {listCountLabel !== null
              ? listCountLabel
              : creator.relatedPostCount || 0}
          </div>
          <div className="text-[11px] text-[#6B7280]">
            {listCountLabel !== null ? "所属リスト" : "関連投稿"}
          </div>
        </div>
      </div>
      {creator.externalUrl ? (
        <a
          href={creator.externalUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          外部リンク <ExternalLink className="w-3 h-3" />
        </a>
      ) : null}
    </button>
  );
}
