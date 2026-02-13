import { detectPlatform } from "@/utils/platformDetection";
import { TikTokTable } from "./PostsTable/TikTokTable";
import { YouTubeTable } from "./PostsTable/YouTubeTable";
import { XTable } from "./PostsTable/XTable";
import { InstagramTable } from "./PostsTable/InstagramTable";

const HISTORY_TABLE_FOUNDATION_CLASS = [
  "flex-1 min-h-0 overflow-auto relative",
  "[&_table]:min-w-full",
  "[&_table]:border-0",
  "[&_table]:[border-collapse:separate]",
  "[&_table]:[border-spacing:0]",
  "[&_thead]:bg-gray-50",
  "[&_th]:px-4",
  "[&_th]:py-3",
  "[&_th]:text-sm",
  "[&_th]:font-bold",
  "[&_th]:text-gray-500",
  "[&_th]:uppercase",
  "[&_th]:tracking-wider",
  "[&_th]:whitespace-nowrap",
  "[&_th]:border-b",
  "[&_th]:border-gray-200",
  "[&_th]:sticky",
  "[&_th]:top-0",
  "[&_th]:z-10",
  "[&_th]:bg-gray-50",
  "[&_td]:align-middle",
  "[&_tbody]:divide-y",
  "[&_tbody]:divide-gray-200",
].join(" ");

const HISTORY_TABLE_SURFACE_CLASS =
  "h-full min-h-0 flex flex-col rounded-xl border border-[#E5E7EB] bg-white shadow-sm overflow-hidden";

export function PostsTable({ posts, creators, searchQuery, footer = null }) {
  const platform = detectPlatform(posts);

  if (platform === "tiktok") {
    return (
      <div className={HISTORY_TABLE_SURFACE_CLASS}>
        <div className={HISTORY_TABLE_FOUNDATION_CLASS}>
          <TikTokTable posts={posts} />
        </div>
        {footer ? (
          <div className="flex-shrink-0 border-t border-gray-200 bg-white px-4 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    );
  }

  if (platform === "youtube") {
    return (
      <div className={HISTORY_TABLE_SURFACE_CLASS}>
        <div className={HISTORY_TABLE_FOUNDATION_CLASS}>
          <YouTubeTable
            posts={posts}
            creators={creators}
            searchQuery={searchQuery}
          />
        </div>
        {footer ? (
          <div className="flex-shrink-0 border-t border-gray-200 bg-white px-4 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    );
  }

  if (platform === "x") {
    return (
      <div className={HISTORY_TABLE_SURFACE_CLASS}>
        <div className={HISTORY_TABLE_FOUNDATION_CLASS}>
          <XTable posts={posts} />
        </div>
        {footer ? (
          <div className="flex-shrink-0 border-t border-gray-200 bg-white px-4 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className={HISTORY_TABLE_SURFACE_CLASS}>
      <div className={HISTORY_TABLE_FOUNDATION_CLASS}>
        <InstagramTable posts={posts} />
      </div>
      {footer ? (
        <div className="flex-shrink-0 border-t border-gray-200 bg-white px-4 py-3">
          {footer}
        </div>
      ) : null}
    </div>
  );
}
