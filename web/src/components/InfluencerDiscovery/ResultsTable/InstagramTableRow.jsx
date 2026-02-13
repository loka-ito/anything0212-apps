export function InstagramTableRow({ result, iconMap, col1Width, col2Width }) {
  const uname = (result.ownerUsername || "").toLowerCase();
  const authorIcon = (uname && iconMap[uname]) || result.profileImageUrl;
  const postedAt = result.postDate
    ? new Date(result.postDate).toLocaleString("ja-JP")
    : "-";

  return (
    <tr className="hover:bg-[#F9FAFB] transition-colors align-middle">
      <td className={`px-4 py-4 sticky left-0 z-10 bg-white ${col1Width}`}>
        <a
          href={result.postUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 group"
        >
          <div className="w-16 h-16 rounded-md bg-[#F3F4F6] overflow-hidden flex items-center justify-center border border-[#E5E7EB]">
            {result.thumbnailUrl ? (
              <img
                src={result.thumbnailUrl}
                alt={result.postId || "post"}
                loading="lazy"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="text-[10px] text-[#9CA3AF]">No Image</div>
            )}
          </div>
          <span className="text-sm text-[#2563EB] group-hover:underline truncate max-w-[180px]">
            リンク
          </span>
        </a>
      </td>
      <td
        className={`px-4 py-4 sticky left-[220px] z-10 bg-white ${col2Width}`}
      >
        <div className="flex items-center min-w-[200px] gap-3">
          <div className="w-9 h-9 rounded-full overflow-hidden bg-[#F3F4F6] border border-[#E5E7EB]">
            {authorIcon ? (
              <img
                src={authorIcon}
                alt={result.ownerUsername || "user"}
                loading="lazy"
                className="w-full h-full object-cover"
              />
            ) : null}
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-medium text-[#111827]">
              {result.ownerFullName || result.ownerUsername}
            </span>
            <span className="text-xs text-[#6B7280]">
              @{result.ownerUsername}
            </span>
          </div>
        </div>
      </td>
      <td className="px-4 py-4">
        <div className="text-sm text-[#111827] max-w-[300px] truncate">
          {result.postCaption || "-"}
        </div>
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap">
        {postedAt}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] text-right">
        {result.likesCount?.toLocaleString() || 0}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] text-right">
        {result.commentsCount?.toLocaleString() || 0}
      </td>
      <td className="px-4 py-4">
        <div className="text-sm text-[#111827] max-w-[200px] truncate">
          {result.hashtags || "-"}
        </div>
      </td>
      <td className="px-4 py-4">
        <div className="text-sm text-[#111827] max-w-[150px] truncate">
          {result.mentions || "-"}
        </div>
      </td>
      <td className="px-4 py-4">
        <div className="text-sm text-[#111827] max-w-[150px] truncate">
          {result.taggedAccounts || "-"}
        </div>
      </td>
      <td className="px-4 py-4">
        <div className="text-sm text-[#111827] max-w-[150px] truncate">
          {result.locationName || "-"}
        </div>
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap">
        {result.postType || "-"}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap">
        {result.postFormat || "-"}
      </td>
      <td className="px-4 py-4">
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${result.isSponsored ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[#E5E7EB] text-[#6B7280]"}`}
        >
          {result.isSponsored ? "はい" : "いいえ"}
        </span>
      </td>
    </tr>
  );
}
