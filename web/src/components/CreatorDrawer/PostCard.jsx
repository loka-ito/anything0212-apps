import { Heart, MessageCircle, PlayCircle } from "lucide-react";

function isBlockedInstagramCdnUrl(url) {
  const u = String(url || "");
  if (!u) return false;
  return (
    u.includes("cdninstagram.com") ||
    u.includes("fbcdn.net") ||
    u.includes("instagram.")
  );
}

export function PostCard({
  post,
  showEngRate = false,
  showPostDate = false,
  onClick,
}) {
  const rawThumb = post?.thumbnailUrl || null;
  const safeThumb = isBlockedInstagramCdnUrl(rawThumb) ? null : rawThumb;
  const hasThumb = post.mediaStatus !== "deleted" && !!safeThumb;
  const postDateLabel =
    showPostDate && post.postDate
      ? new Date(post.postDate).toLocaleDateString("ja-JP")
      : null;

  const cardClass =
    "group w-full bg-white border border-[#E5E5EA] rounded-xl overflow-hidden shadow-sm text-left transition-all hover:-translate-y-[1px] hover:shadow-[0_10px_30px_rgba(15,23,42,0.10)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#BFDBFE]";

  return (
    <button
      type="button"
      onClick={() => {
        if (typeof onClick === "function") onClick(post);
      }}
      className={cardClass}
    >
      {hasThumb ? (
        <img
          src={safeThumb}
          alt={"post"}
          className="w-full h-[140px] object-cover"
          loading="lazy"
        />
      ) : (
        <div className="w-full h-[140px] bg-[#F2F2F7] flex items-center justify-center text-[11px] text-[#A1A1A6]">
          {post.mediaStatus === "deleted" ? "メディア未保存" : "サムネイルなし"}
        </div>
      )}
      <div className="p-3 flex flex-col gap-1">
        {postDateLabel ? (
          <div className="text-[11px] text-[#6B7280]">
            投稿日: {postDateLabel}
          </div>
        ) : null}
        <div className="flex items-center gap-2 text-[11px] text-[#6B7280]">
          <span className="inline-flex items-center gap-0.5">
            <Heart className="w-3 h-3" />
            {post.likesCount || 0}
          </span>
          <span className="inline-flex items-center gap-0.5">
            <MessageCircle className="w-3 h-3" />
            {post.commentsCount || 0}
          </span>
          <span className="inline-flex items-center gap-0.5">
            <PlayCircle className="w-3 h-3" />
            {post.viewsCount || 0}
          </span>
        </div>
        {showEngRate && post.engRate != null ? (
          <div className="text-[11px] text-[#6B7280]">
            ENG率: {post.engRate.toFixed(2)}
          </div>
        ) : null}
        {post?.postCaption ? (
          <div className="mt-1 text-[11px] leading-4 text-[#6B7280] line-clamp-2">
            {String(post.postCaption)}
          </div>
        ) : null}
      </div>
    </button>
  );
}
