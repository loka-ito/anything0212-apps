import { localDateTime } from "@/utils/formatters";

export function YouTubeTableRow({ result }) {
  const id = result.id || result.postId || "";
  const thumb = result.thumbnailUrl || result.displayUrl || "";
  const videoUrl = result.url || result.postUrl || "";
  const title = result.title || result.postCaption || "";
  const channelName = result.channelName || result.ownerFullName || "";
  const channelUrl = result.channelUrl || "";
  const handle = result.channelUsername || result.ownerUsername || "";
  const date = result.date || result.postDate || "";
  const views = Number(result.viewCount || 0);
  const likes = Number(result.likes || result.likesCount || 0);
  const comments = Number(result.commentsCount || 0);
  const duration = result.duration || "";
  const hashtagsArr = Array.isArray(result.hashtags)
    ? result.hashtags
    : (result.hashtagsString || "")
        .split("|")
        .map((x) => x.trim())
        .filter(Boolean);
  const hashtagsText = hashtagsArr.length
    ? hashtagsArr.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" | ")
    : "-";
  const text = result.text || "";
  const excerpt = text
    ? text.length > 150
      ? text.slice(0, 150) + "…"
      : text
    : "-";
  const subs = Number(result.numberOfSubscribers || 0);
  const input = result.input || "";

  return (
    <tr className="hover:bg-[#F9FAFB] transition-colors align-middle">
      {/* 動画（サムネ＋リンク） */}
      <td className="px-4 py-4 text-sm">
        {thumb ? (
          <a
            href={videoUrl || thumb}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 group"
          >
            <div className="w-16 h-16 rounded-md bg-[#F3F4F6] overflow-hidden flex items-center justify-center border border-[#E5E7EB]">
              <img
                src={thumb}
                alt={id || "video"}
                loading="lazy"
                className="w-full h-full object-cover"
              />
            </div>
            <span className="text-sm text-[#2563EB] group-hover:underline truncate max-w-[180px]">
              リンク
            </span>
          </a>
        ) : (
          <span className="text-[#6B7280]">-</span>
        )}
      </td>
      {/* タイトル */}
      <td
        className="px-4 py-4 text-sm max-w-[360px] truncate"
        title={title || "-"}
      >
        {title || "-"}
      </td>
      {/* チャンネル名（リンク） */}
      <td className="px-4 py-4 text-sm">
        {channelName ? (
          <a
            href={channelUrl || "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#111827] hover:underline"
          >
            {channelName}
          </a>
        ) : (
          "-"
        )}
      </td>
      {/* ハンドル名 */}
      <td className="px-4 py-4 text-sm">{handle ? `@${handle}` : "-"}</td>
      {/* 投稿日時 */}
      <td className="px-4 py-4 text-sm whitespace-nowrap">
        {localDateTime(date)}
      </td>
      {/* 数値はそのまま3桁区切り */}
      <td className="px-4 py-4 text-sm text-right">{views.toLocaleString()}</td>
      <td className="px-4 py-4 text-sm text-right">{likes.toLocaleString()}</td>
      <td className="px-4 py-4 text-sm text-right">
        {comments.toLocaleString()}
      </td>
      {/* 動画時間 */}
      <td className="px-4 py-4 text-sm whitespace-nowrap">{duration || "-"}</td>
      {/* ハッシュタグ */}
      <td className="px-4 py-4 text-sm">{hashtagsText}</td>
      {/* 投稿本文（説明） */}
      <td
        className="px-4 py-4 text-sm max-w-[360px] truncate"
        title={text || "-"}
      >
        {excerpt}
      </td>
      {/* 登録者数 */}
      <td className="px-4 py-4 text-sm text-right">{subs.toLocaleString()}</td>
      {/* 検索キーワード */}
      <td className="px-4 py-4 text-sm">{input || "-"}</td>
    </tr>
  );
}
