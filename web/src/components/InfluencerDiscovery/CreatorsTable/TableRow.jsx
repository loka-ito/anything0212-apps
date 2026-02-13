import { ThumbnailGallery } from "./ThumbnailGallery";

export function TableRow({ row, platform = "instagram" }) {
  const formatNumber = (n) => Number(n || 0).toLocaleString();
  const format2 = (v) => {
    const num = Number(v);
    if (!Number.isFinite(num)) return "-";
    return num.toFixed(2);
  };

  const ff = row.ffRatio == null ? "-" : row.ffRatio.toFixed(2);
  const relAvgEngRate =
    row.relatedAvgEngRate == null
      ? "-"
      : (row.relatedAvgEngRate * 100).toFixed(2) + "%";
  const lpAvgEngRate =
    row.latestAvgEngRate == null
      ? "-"
      : (row.latestAvgEngRate * 100).toFixed(2) + "%";
  const extLink = row.externalUrl;

  if (platform === "tiktok") {
    // FF% = follows / followers * 100
    const ffPercent =
      row.followersCount > 0
        ? (
            (Number(row.followsCount || 0) / Number(row.followersCount || 0)) *
            100
          ).toFixed(2) + "%"
        : "-";
    const profileUrl =
      row.profileUrl ||
      (row.username ? `https://www.tiktok.com/@${row.username}` : "");
    return (
      <tr className="hover:bg-[#F9FAFB] transition-colors align-middle">
        {/* ユーザーIDはUI非表示（CSV用）: row.authorId */}
        <td className="px-4 py-4 sticky left-0 z-10 bg-white w-[80px] min-w-[80px] max-w-[80px]">
          <div className="w-10 h-10 rounded-full overflow-hidden bg-[#F3F4F6] border border-[#E5E7EB]">
            {row.iconUrl ? (
              <img
                src={row.iconUrl}
                alt={row.username}
                className="w-full h-full object-cover"
              />
            ) : null}
          </div>
        </td>
        <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap sticky left-[80px] z-10 bg-white w-[220px] min-w-[220px] max-w-[220px]">
          {profileUrl ? (
            <a
              href={profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#2563EB] hover:underline"
              title={`@${row.username}`}
            >
              @{row.username}
            </a>
          ) : (
            <>@{row.username}</>
          )}
        </td>
        {/* ニックネーム → ユーザーネーム */}
        <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap">
          {row.nickName || row.fullName || "-"}
        </td>
        <td
          className="px-4 py-4 text-sm max-w-[320px] truncate"
          title={row.biography || "-"}
        >
          {(row.biography || "-").slice(0, 60)}
          {(row.biography || "").length > 60 ? "…" : ""}
        </td>
        <td className="px-4 py-4 text-sm whitespace-nowrap">
          {row.bioLink ? (
            <a
              href={row.bioLink}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#2563EB] hover:underline"
            >
              リンク
            </a>
          ) : (
            "-"
          )}
        </td>
        <td className="px-4 py-4 text-sm">
          {row.commerceUser ? "はい" : "いいえ"}
        </td>
        <td className="px-4 py-4 text-sm">
          {row.ttSeller ? "はい" : "いいえ"}
        </td>
        <td className="px-4 py-4 text-sm">
          {row.verified ? "はい" : "いいえ"}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {formatNumber(row.followersCount)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {formatNumber(row.followsCount)}
        </td>
        <td className="px-4 py-4 text-sm text-right">{ffPercent}</td>
        <td className="px-4 py-4 text-sm text-right">
          {formatNumber(row.friendsCount)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {formatNumber(row.relatedPostsCount)}
        </td>
        {/* 追加: 関連動画サムネイル */}
        <td className="px-4 py-4">
          <ThumbnailGallery thumbnails={row.relatedThumbs || []} />
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgPlay)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgLikes)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgComments)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgShare)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgCollect)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {formatNumber(row.videoCount)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {formatNumber(row.heartCount)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.avgHeart)}
        </td>
        {/* ライブ配信ルームIDは削除 */}
      </tr>
    );
  }

  if (platform === "youtube") {
    const profileUrl = row.externalUrl || "";
    const latest = row.latestRelatedPostAt
      ? new Date(row.latestRelatedPostAt).toLocaleDateString("ja-JP")
      : "-";

    return (
      <tr className="hover:bg-[#F9FAFB] transition-colors align-middle">
        {/* プロフィール画像 */}
        <td className="px-4 py-4 sticky left-0 z-10 bg-white w-[80px] min-w-[80px] max-w-[80px]">
          <div className="w-10 h-10 rounded-full overflow-hidden bg-[#F3F4F6] border border-[#E5E7EB]">
            {row.iconUrl ? (
              <img
                src={row.iconUrl}
                alt={row.username}
                className="w-full h-full object-cover"
              />
            ) : null}
          </div>
        </td>
        {/* クリエイター名（リンク） */}
        <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap sticky left-[80px] z-10 bg-white w-[240px] min-w-[240px] max-w-[240px]">
          {profileUrl ? (
            <a
              href={profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#2563EB] hover:underline"
            >
              {row.fullName || row.username}
            </a>
          ) : (
            <>{row.fullName || row.username}</>
          )}
        </td>
        {/* ハンドル名 */}
        <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap">
          @{row.username}
        </td>
        {/* 登録者数 */}
        <td className="px-4 py-4 text-sm text-right">
          {formatNumber(row.followersCount)}
        </td>
        {/* 関連動画数 */}
        <td className="px-4 py-4 text-sm text-right">
          {formatNumber(row.relatedPostsCount)}
        </td>
        {/* 最新の関連動画投稿日 */}
        <td className="px-4 py-4 text-sm">{latest}</td>
        {/* 平均再生/高評価/コメント（小数第2位まで） */}
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgPlay)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgLikes)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgComments)}
        </td>
        {/* ハッシュタグ一覧 */}
        <td
          className="px-4 py-4 text-sm max-w-[320px] truncate"
          title={row.relatedHashtagsText || "-"}
        >
          {row.relatedHashtagsText || "-"}
        </td>
        {/* 検索キーワード */}
        <td className="px-4 py-4 text-sm">{row.input || "-"}</td>
      </tr>
    );
  }

  if (platform === "x") {
    // FF比率 = フォロワー数 ÷ フォロー数（フォロー数が0なら「-」）
    const follows = Number(row.followsCount || 0);
    const followers = Number(row.followersCount || 0);
    const ffRatio = follows > 0 ? (followers / follows).toFixed(2) : "-";
    const profileUrl =
      row.profileUrl || (row.username ? `https://x.com/${row.username}` : "");
    const latest = row.latestRelatedPostAt
      ? new Date(row.latestRelatedPostAt).toLocaleString("ja-JP")
      : "-";

    return (
      <tr className="hover:bg-[#F9FAFB] transition-colors align-middle">
        {/* プロフィール画像 */}
        <td className="px-4 py-4 sticky left-0 z-10 bg-white w-[80px] min-w-[80px] max-w-[80px]">
          <div className="w-10 h-10 rounded-full overflow-hidden bg-[#F3F4F6] border border-[#E5E7EB]">
            {row.iconUrl ? (
              <img
                src={row.iconUrl}
                alt={row.username}
                className="w-full h-full object-cover"
              />
            ) : null}
          </div>
        </td>
        {/* クリエイター名（表示名）にプロフィールリンク */}
        <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap sticky left-[80px] z-10 bg-white w-[240px] min-w-[240px] max-w-[240px]">
          {profileUrl ? (
            <a
              href={profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#2563EB] hover:underline"
            >
              {row.fullName || row.username}
            </a>
          ) : (
            <>{row.fullName || row.username}</>
          )}
        </td>
        {/* ハンドル名（@あり） */}
        <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap">
          @{row.username}
        </td>
        {/* フォロワー/フォロー/FF比率 */}
        <td className="px-4 py-4 text-sm text-right">
          {formatNumber(followers)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {formatNumber(follows)}
        </td>
        <td className="px-4 py-4 text-sm text-right">{ffRatio}</td>
        {/* 関連ポスト数・最新日時 */}
        <td className="px-4 py-4 text-sm text-right">
          {formatNumber(row.relatedPostsCount)}
        </td>
        <td className="px-4 py-4 text-sm">{latest}</td>
        {/* 平均値（小数第2位） */}
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgLikes)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgShare)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgComments)}
        </td>
        <td className="px-4 py-4 text-sm text-right">
          {format2(row.relatedAvgPlay)}
        </td>
        {/* ハッシュタグ一覧（関連ポスト） */}
        <td
          className="px-4 py-4 text-sm max-w-[320px] truncate"
          title={row.relatedHashtagsText || "-"}
        >
          {row.relatedHashtagsText || "-"}
        </td>
        {/* 検索キーワード */}
        <td className="px-4 py-4 text-sm">{row.input || "-"}</td>
      </tr>
    );
  }

  return (
    <tr className="hover:bg-[#F9FAFB] transition-colors align-middle">
      <td className="px-4 py-4 sticky left-0 z-10 bg-white w-[120px] min-w-[120px] max-w-[120px]">
        <div className="w-20 h-20 rounded-full overflow-hidden bg-[#F3F4F6] border border-[#E5E7EB]">
          {row.iconUrl ? (
            <img
              src={row.iconUrl}
              alt={row.username}
              className="w-full h-full object-cover"
            />
          ) : null}
        </div>
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap sticky left-[120px] z-10 bg-white w-[200px] min-w-[200px] max-w-[200px]">
        @{row.username}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap">
        {row.fullName || "-"}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] max-w-[280px] truncate">
        {row.biography || "-"}
      </td>
      <td className="px-4 py-4 text-sm whitespace-nowrap">
        {extLink ? (
          <a
            href={extLink}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#2563EB] hover:underline"
          >
            リンク
          </a>
        ) : (
          "-"
        )}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {Number(row.followersCount || 0).toLocaleString()}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {Number(row.followsCount || 0).toLocaleString()}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {ff}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {row.relatedPostsCount}
      </td>
      <td className="px-4 py-4">
        <ThumbnailGallery thumbnails={row.relatedThumbs || []} />
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap">
        {row.latestRelatedPostAt
          ? new Date(row.latestRelatedPostAt).toLocaleString("ja-JP")
          : "-"}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {row.relatedAvgEng.toFixed(1)}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {relAvgEngRate}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {row.relatedAvgLikes.toFixed(1)}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {row.relatedAvgComments.toFixed(1)}
      </td>
      <td className="px-4 py-4">
        <ThumbnailGallery thumbnails={row.latest12Thumbs || []} />
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {row.latestAvgEng.toFixed(1)}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {lpAvgEngRate}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {row.latestAvgLikes.toFixed(1)}
      </td>
      <td className="px-4 py-4 text-sm text-[#111827] whitespace-nowrap text-right">
        {row.latestAvgComments.toFixed(1)}
      </td>
    </tr>
  );
}
