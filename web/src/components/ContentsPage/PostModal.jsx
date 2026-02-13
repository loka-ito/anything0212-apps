import { useEffect } from "react";
import { createPortal } from "react-dom";
import { ExternalLink } from "lucide-react";
import { AvatarWithPlatformBadge } from "./AvatarWithPlatformBadge";
import { FlatCommentIcon } from "./FlatCommentIcon";

export function PostModal({
  selectedPost,
  selectedNormalized,
  isOwnerLike,
  actionLoading,
  onClose,
  onPrev,
  onNext,
  onTombstone,
  onMediaDelete,
}) {
  useEffect(() => {
    if (typeof document === "undefined") return;

    if (!selectedPost) {
      try {
        delete document.body.dataset.ulkaPostModalOpen;
      } catch {
        // ignore
      }
      return;
    }

    document.body.dataset.ulkaPostModalOpen = "1";
    return () => {
      try {
        delete document.body.dataset.ulkaPostModalOpen;
      } catch {
        // ignore
      }
    };
  }, [selectedPost]);

  if (!selectedPost) return null;

  const canPrev = typeof onPrev === "function";
  const canNext = typeof onNext === "function";

  const isBrowser = typeof document !== "undefined";

  const modalUi = (
    <div
      className="fixed inset-0 z-[9999]"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/35 backdrop-blur-[1px]" />

      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div className="relative">
          <div
            className="h-[min(640px,calc(100vh-32px))] w-[min(980px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-[#D2D2D7] bg-white shadow-[0_24px_64px_rgba(15,23,42,0.22)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-full">
              <div className="w-[60%] bg-[#111827]">
                <div className="relative h-full w-full">
                  {selectedNormalized?.img &&
                  selectedPost?.mediaStatus !== "deleted" ? (
                    <img
                      src={selectedNormalized.img}
                      alt={selectedNormalized?.caption || "post"}
                      className="absolute inset-0 h-full w-full object-contain"
                    />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">
                      メディア未保存
                    </div>
                  )}
                </div>
              </div>

              <div className="flex w-[40%] flex-col">
                <div className="border-b border-[#E5E7EB] px-5 py-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <AvatarWithPlatformBadge
                      avatarUrl={selectedNormalized?.avatarUrl || ""}
                      platform={selectedNormalized?.platform}
                      alt={selectedNormalized?.displayName || "user"}
                      sizeClass="h-9 w-9"
                      iconClass="h-4 w-4 text-slate-900"
                    />
                    <div className="truncate text-sm font-semibold text-[#1D1D1F]">
                      {selectedNormalized?.displayName || "unknown"}
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-auto px-5 py-4">
                  {selectedNormalized?.caption ? (
                    <div className="text-sm text-[#1D1D1F] whitespace-pre-wrap break-words">
                      {selectedNormalized.caption}
                    </div>
                  ) : (
                    <div className="text-sm text-[#9CA3AF]">
                      （キャプションなし）
                    </div>
                  )}

                  <div className="mt-4 border-t border-[#E5E7EB]" />

                  <div className="mt-3 flex items-center justify-between text-xs text-[#6E6E73]">
                    <span className="tabular-nums">
                      {selectedNormalized?.dt || "\u00A0"}
                    </span>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <span aria-hidden="true" className="text-[#9CA3AF]">
                          ♡
                        </span>
                        {selectedNormalized?.likesCount ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <FlatCommentIcon />
                        {selectedNormalized?.commentsCount ?? 0}
                      </span>
                    </div>
                  </div>

                  {selectedPost?.mediaStatus === "deleted" ? (
                    <div className="mt-3 inline-flex px-2 py-1 rounded text-xs bg-[#FEF3C7] text-[#92400E]">
                      Media Deleted
                    </div>
                  ) : null}
                </div>

                <div className="border-t border-[#E5E7EB] px-5 py-4 space-y-3">
                  {selectedPost?.postUrl ? (
                    <a
                      href={selectedPost.postUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#007AFF] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#006BE6]"
                    >
                      投稿ページを開く <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="inline-flex w-full items-center justify-center rounded-[10px] bg-[#E5E7EB] px-4 py-2.5 text-sm font-semibold text-[#6E6E73] cursor-not-allowed"
                    >
                      投稿ページを開く
                    </button>
                  )}

                  {isOwnerLike ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={onTombstone}
                        disabled={actionLoading}
                        className="inline-flex items-center justify-center rounded-[10px] border border-red-300 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        この投稿を削除（墓石）
                      </button>
                      <button
                        type="button"
                        onClick={onMediaDelete}
                        disabled={
                          actionLoading ||
                          selectedPost?.mediaStatus === "deleted"
                        }
                        className="inline-flex items-center justify-center rounded-[10px] border border-orange-300 px-3 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-50 disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        メディアを削除
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {canPrev ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPrev();
              }}
              className="absolute left-2 sm:-left-16 md:-left-24 top-1/2 -translate-y-1/2 inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#D2D2D7] bg-white/90 text-[#1D1D1F] shadow-[0_8px_24px_rgba(15,23,42,0.16)] backdrop-blur hover:bg-white"
              aria-label="前へ"
              title="前へ"
            >
              <span className="text-2xl leading-none">‹</span>
            </button>
          ) : null}

          {canNext ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNext();
              }}
              className="absolute right-2 sm:-right-16 md:-right-24 top-1/2 -translate-y-1/2 inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#D2D2D7] bg-white/90 text-[#1D1D1F] shadow-[0_8px_24px_rgba(15,23,42,0.16)] backdrop-blur hover:bg-white"
              aria-label="次へ"
              title="次へ"
            >
              <span className="text-2xl leading-none">›</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );

  if (!isBrowser) return null;
  return createPortal(modalUi, document.body);
}
