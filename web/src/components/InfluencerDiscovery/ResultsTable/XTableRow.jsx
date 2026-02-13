import { localDateTime } from "@/utils/formatters";

export function XTableRow({ result }) {
  const id = result.id || result.postId || "";
  const coverSrc =
    result.videoMetaCoverUrl || result.thumbnailUrl || result.displayUrl || "";
  const postUrl = result.webVideoUrl || result.postUrl || result.url || "";
  const createdAt = result.createTime || result.postDate || "";
  const text = result.fullText || result.text || result.postCaption || "";

  const toNum = (v) => Number(v || 0);
  const likes = toNum(result.diggCount || result.likesCount);
  const retweets = toNum(result.shareCount || result.retweetCount);
  const replies = toNum(result.commentCount || result.replyCount);
  const quotes = toNum(result.quoteCount);
  const views = toNum(result.playCount || result.viewCount);

  const hashtagsArr = Array.isArray(result.hashtags) ? result.hashtags : [];
  const hashtagsText = hashtagsArr.length
    ? hashtagsArr.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" | ")
    : "-";

  const mentionArr = Array.isArray(result.mentionNames)
    ? result.mentionNames
    : [];
  const mentionsText = mentionArr.length ? mentionArr.join(" | ") : "-";

  const externalUrlsArr = Array.isArray(result.externalUrls)
    ? result.externalUrls
    : [];
  const externalUrlsText = externalUrlsArr.length
    ? externalUrlsArr.join(" | ")
    : "-";

  const lang = result.textLanguage || result.lang || "";
  const input = result.input || "";

  const authorAvatar = result.authorAvatar || result.profileImageUrl || "";
  const authorDisplay = result.authorNickName || result.ownerFullName || "";
  const authorHandle = result.authorName || result.ownerUsername || "";
  const authorProfileUrl =
    result.authorProfileUrl ||
    (authorHandle ? `https://x.com/${authorHandle}` : "");

  return (
    <tr className="hover:bg-[#F9FAFB] transition-colors align-middle">
      {/* 投稿（サムネ＋リンク） */}
      <td className="px-4 py-4 text-sm">
        {coverSrc ? (
          <a
            href={postUrl || coverSrc}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 group"
          >
            <div className="w-16 h-16 rounded-md bg-[#F3F4F6] overflow-hidden flex items-center justify-center border border-[#E5E7EB]">
              <img
                src={coverSrc}
                alt={id || "post"}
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
      {/* 投稿日時 */}
      <td className="px-4 py-4 text-sm whitespace-nowrap">
        {localDateTime(createdAt)}
      </td>
      {/* 投稿本文 */}
      <td
        className="px-4 py-4 text-sm max-w-[360px] truncate"
        title={text || "-"}
      >
        {text || "-"}
      </td>
      {/* 数値（K/Mなし、そのまま） */}
      <td className="px-4 py-4 text-sm text-right">{likes.toLocaleString()}</td>
      <td className="px-4 py-4 text-sm text-right">
        {retweets.toLocaleString()}
      </td>
      <td className="px-4 py-4 text-sm text-right">
        {replies.toLocaleString()}
      </td>
      <td className="px-4 py-4 text-sm text-right">
        {quotes.toLocaleString()}
      </td>
      <td className="px-4 py-4 text-sm text-right">{views.toLocaleString()}</td>
      {/* ハッシュタグ */}
      <td className="px-4 py-4 text-sm">{hashtagsText}</td>
      {/* メンション一覧（@なしで ' | ' 連結） */}
      <td className="px-4 py-4 text-sm">{mentionsText}</td>
      {/* 外部リンク */}
      <td
        className="px-4 py-4 text-sm max-w-[360px] truncate"
        title={externalUrlsText}
      >
        {externalUrlsText}
      </td>
      {/* 本文言語 */}
      <td className="px-4 py-4 text-sm">{lang || "-"}</td>
      {/* 投稿入力値（末尾） */}
      <td className="px-4 py-4 text-sm">{input || "-"}</td>
      {/* 投稿者プロフィール画像 */}
      <td className="px-4 py-4 text-sm">
        {authorAvatar ? (
          <div className="w-9 h-9 rounded-full overflow-hidden bg-[#F3F4F6] border border-[#E5E7EB]">
            <img
              src={authorAvatar}
              alt={authorHandle || "user"}
              loading="lazy"
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          <span className="text-[#6B7280]">-</span>
        )}
      </td>
      {/* 投稿者名（表示名） */}
      <td className="px-4 py-4 text-sm">{authorDisplay || "-"}</td>
      {/* ハンドル名（@あり） → プロフィールにリンク */}
      <td className="px-4 py-4 text-sm">
        {authorHandle ? (
          <a
            href={authorProfileUrl || "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#111827] hover:underline"
          >
            @{authorHandle}
          </a>
        ) : (
          "-"
        )}
      </td>
    </tr>
  );
}
