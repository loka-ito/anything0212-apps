import { localDateTime } from "@/utils/formatters";

export function TikTokTableRow({ result }) {
  const id = result.id || result.postId || "";
  // Prefer hosted fields first (set during history save) and fall back to raw
  const coverSrc =
    result.thumbnailUrl || result.displayUrl || result.videoMetaCoverUrl || "";
  const webVideoUrl = result.webVideoUrl || result.postUrl || "";
  const createTime = result.createTime || result.postDate || "";
  const text = result.text || result.postCaption || "";

  const toNum = (v) => Number(v || 0);
  const playCount = toNum(result.playCount ?? result.playCount);
  const diggCount = toNum(result.diggCount ?? result.likesCount);
  const commentCount = toNum(result.commentCount ?? result.commentsCount);
  const shareCount = toNum(result.shareCount);
  const collectCount = toNum(result.collectCount);
  const isSlideshow = !!result.isSlideshow;
  const isSponsored = !!result.isSponsored;

  const mentionNames = Array.isArray(result.mentionNames)
    ? result.mentionNames
    : result.mentions
      ? String(result.mentions)
          .split(/[\s,]+/)
          .map((s) => s.replace(/^@/, "").trim())
          .filter(Boolean)
      : [];
  const hashtags = Array.isArray(result.hashtags)
    ? result.hashtags
    : Array.isArray(result.hashtagsArray)
      ? result.hashtagsArray
      : result.hashtags
        ? String(result.hashtags)
            .split(/,\s*/)
            .map((s) => s.replace(/^#/, "").trim())
            .filter(Boolean)
        : [];
  const textLanguage = result.textLanguage || "";
  const input = result.input || "";

  const authorId = result.authorId || result.ownerId || ""; // UIでは非表示（CSV用）
  // Prefer hosted profile image first
  const authorAvatar = result.profileImageUrl || result.authorAvatar || "";
  const authorName = result.authorName || result.ownerUsername || "";
  const authorNickName = result.authorNickName || result.ownerFullName || "";
  const authorSignature = result.authorSignature || ""; // UIでは非表示だが保持
  const authorBioLink = result.authorBioLink || ""; // UIでは非表示だが保持
  const authorProfileUrl =
    result.authorProfileUrl ||
    (authorName ? `https://www.tiktok.com/@${authorName}` : "");
  const authorCommerceUser = !!result.authorCommerceUser; // 非表示
  const authorTtSeller = !!result.authorTtSeller; // 非表示
  const authorVerified = !!result.authorVerified; // 非表示
  const authorFans = toNum(result.authorFans); // 非表示
  const authorFollowing = toNum(result.authorFollowing); // 非表示
  const authorFriends = toNum(result.authorFriends); // 非表示
  const authorVideo = toNum(result.authorVideo); // 非表示
  const authorHeart = toNum(result.authorHeart); // 非表示
  const authorAvgHeart = Number(
    result.authorAvgHeart != null
      ? result.authorAvgHeart
      : authorVideo > 0
        ? authorHeart / authorVideo
        : 0,
  ); // 非表示
  const authorRoomId = result.authorRoomId || ""; // 非表示

  const mentionText = mentionNames.length
    ? mentionNames.map((n) => `@${n}`).join(", ")
    : "-";
  const hashtagsText = hashtags.length
    ? hashtags.map((h) => `#${h}`).join(", ")
    : "-";

  return (
    <tr className="hover:bg-[#F9FAFB] transition-colors align-middle">
      {/* 投稿IDはUI非表示 */}
      {/* 動画カバー: サムネイル＋動画リンク */}
      <td className="px-4 py-4 text-sm">
        {coverSrc ? (
          <a
            href={webVideoUrl || coverSrc}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 group"
          >
            <div className="w-16 h-16 rounded-md bg-[#F3F4F6] overflow-hidden flex items-center justify-center border border-[#E5E7EB]">
              <img
                src={coverSrc}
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
      {/* 動画URL列は削除 */}
      <td className="px-4 py-4 text-sm whitespace-nowrap">
        {localDateTime(createTime)}
      </td>
      <td
        className="px-4 py-4 text-sm max-w-[360px] truncate"
        title={text || "-"}
      >
        {text || "-"}
      </td>
      <td className="px-4 py-4 text-sm text-right">
        {playCount.toLocaleString()}
      </td>
      <td className="px-4 py-4 text-sm text-right">
        {diggCount.toLocaleString()}
      </td>
      <td className="px-4 py-4 text-sm text-right">
        {commentCount.toLocaleString()}
      </td>
      <td className="px-4 py-4 text-sm text-right">
        {shareCount.toLocaleString()}
      </td>
      <td className="px-4 py-4 text-sm text-right">
        {collectCount.toLocaleString()}
      </td>
      <td className="px-4 py-4 text-sm">{isSlideshow ? "はい" : "いいえ"}</td>
      <td className="px-4 py-4 text-sm">{isSponsored ? "はい" : "いいえ"}</td>
      <td className="px-4 py-4 text-sm">{mentionText}</td>
      <td className="px-4 py-4 text-sm">{hashtagsText}</td>
      <td className="px-4 py-4 text-sm">{textLanguage || "-"}</td>
      <td className="px-4 py-4 text-sm">{input || "-"}</td>
      {/* 投稿者ユーザーIDはUI非表示 */}
      {/* プロフィール画像 */}
      <td className="px-4 py-4 text-sm">
        {authorAvatar ? (
          <div className="w-9 h-9 rounded-full overflow-hidden bg-[#F3F4F6] border border-[#E5E7EB]">
            <img
              src={authorAvatar}
              alt={authorName || "user"}
              loading="lazy"
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          <span className="text-[#6B7280]">-</span>
        )}
      </td>
      {/* ユーザー名にプロフィールリンク */}
      <td className="px-4 py-4 text-sm">
        {authorName ? (
          <a
            href={authorProfileUrl || "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#111827] hover:underline"
          >
            {authorName}
          </a>
        ) : (
          "-"
        )}
      </td>
      {/* 投稿者ニックネーム → ユーザーネーム */}
      <td className="px-4 py-4 text-sm">{authorNickName || "-"}</td>
    </tr>
  );
}
