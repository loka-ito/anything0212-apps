import React from "react";
import { isBlockedInstagramCdnUrl } from "@/utils/platformUtils";

export function ThumbnailRail({
  items,
  placeholder = "—",
  onItemClick, // (item, index) => void
}) {
  const list = Array.isArray(items) ? items : [];

  if (list.length === 0) {
    return <span className="text-xs text-[#9CA3AF]">{placeholder}</span>;
  }

  const isClickable = typeof onItemClick === "function";

  return (
    <div className="w-full overflow-x-auto">
      <div className="flex flex-nowrap gap-1">
        {list.map((t, i) => {
          const rawThumb = t?.thumbnailUrl;
          const thumb = isBlockedInstagramCdnUrl(rawThumb) ? null : rawThumb;
          const href = t?.postUrl;
          const key = `${thumb || "no-thumb"}-${i}`;

          const imgEl = thumb ? (
            <img
              src={thumb}
              alt={`thumb${i}`}
              className="w-[54px] h-[54px] flex-none rounded object-cover border border-[#E5E7EB] bg-[#F3F4F6]"
              loading="lazy"
            />
          ) : (
            <div className="w-[54px] h-[54px] flex-none rounded border border-[#E5E7EB] bg-[#F3F4F6]" />
          );

          if (isClickable) {
            return (
              <button
                key={key}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onItemClick(t, i);
                }}
                className="block flex-none rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#93C5FD]"
                title="投稿を表示"
              >
                {imgEl}
              </button>
            );
          }

          if (href) {
            return (
              <a
                key={key}
                href={href}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="block flex-none"
                title="投稿を開く"
              >
                {imgEl}
              </a>
            );
          }

          return (
            <div key={key} className="flex-none">
              {imgEl}
            </div>
          );
        })}
      </div>
    </div>
  );
}
