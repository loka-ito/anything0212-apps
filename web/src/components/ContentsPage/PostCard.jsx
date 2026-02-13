import { AvatarWithPlatformBadge } from "./AvatarWithPlatformBadge";
import { SmartSquareThumbnail } from "./SmartSquareThumbnail";
import { FlatCommentIcon } from "./FlatCommentIcon";

export function PostCard({
  img,
  platform,
  avatarUrl,
  displayName,
  captionDisplay,
  likesCount,
  commentsCount,
  dt,
  alt,
  mediaStatus,
  onClick,
}) {
  const cardClass =
    "group w-full p-0 appearance-none text-left overflow-hidden rounded-2xl border border-[#D2D2D7] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all hover:-translate-y-[1px] hover:shadow-[0_8px_24px_rgba(15,23,42,0.10)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#BFDBFE]";

  return (
    <button onClick={onClick} className={cardClass} type="button">
      <div className="relative w-full overflow-hidden rounded-t-2xl bg-[#F3F4F6]">
        <div className="aspect-square" />
        <div className="absolute inset-0">
          {img ? (
            <SmartSquareThumbnail src={img} alt={alt} />
          ) : (
            <div className="w-full h-full overflow-hidden bg-[#111827] flex items-center justify-center text-xs text-[#9CA3AF] leading-[0]">
              メディア未保存
            </div>
          )}
        </div>
      </div>

      <div className="px-4 pt-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <AvatarWithPlatformBadge
              avatarUrl={avatarUrl}
              platform={platform}
              alt={displayName}
              sizeClass="h-9 w-9"
              iconClass="h-4 w-4 text-slate-900"
            />
            <div className="truncate text-sm font-semibold text-[#1D1D1F]">
              {displayName}
            </div>
          </div>

          <div className="mt-2 text-[12.5px] leading-relaxed text-[#6E6E73] line-clamp-2 min-h-[40px]">
            {captionDisplay}
          </div>

          {mediaStatus === "deleted" ? (
            <div className="mt-2">
              <div className="inline-flex px-2 py-1 rounded text-[12.5px] leading-5 bg-[#FEF3C7] text-[#92400E]">
                Media Deleted
              </div>
            </div>
          ) : null}
        </div>

        <div className="mt-3 border-t border-[#E5E7EB]" />
      </div>

      <div className="h-10 px-4 flex items-center justify-between text-xs text-[#6E6E73]">
        <div className="tabular-nums">{dt || "\u00A0"}</div>

        <div className="flex items-center gap-3 tabular-nums">
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="text-[#9CA3AF]">
              ♡
            </span>
            {likesCount}
          </span>

          <span className="inline-flex items-center gap-1">
            <FlatCommentIcon />
            {commentsCount}
          </span>
        </div>
      </div>
    </button>
  );
}
