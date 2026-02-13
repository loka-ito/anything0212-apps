import { SortIcon } from "./SortIcon";

export function TableHeader({ handleSort, sort, platform = "instagram" }) {
  if (platform === "tiktok") {
    return (
      <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
        <tr>
          {/* ユーザーIDはCSVのみ。UIでは非表示 */}
          <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap sticky left-0 z-20 bg-[#F9FAFB] w-[80px] min-w-[80px] max-w-[80px]">
            アイコン
          </th>
          <th
            onClick={() => handleSort("username")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none sticky left-[80px] z-20 bg-[#F9FAFB] w-[220px] min-w-[220px] max-w-[220px]"
          >
            ユーザー名
            <SortIcon col="username" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("nickName")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            ユーザーネーム
            <SortIcon col="nickName" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("biography")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            バイオ
            <SortIcon col="biography" sort={sort} />
          </th>
          <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
            外部リンクURL
          </th>
          <th
            onClick={() => handleSort("commerceUser")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            コマースユーザー
            <SortIcon col="commerceUser" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("ttSeller")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            TikTok Shop出品者
            <SortIcon col="ttSeller" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("verified")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            認証バッジ
            <SortIcon col="verified" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("followersCount")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            フォロワー数
            <SortIcon col="followersCount" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("followsCount")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            フォロー数
            <SortIcon col="followsCount" sort={sort} />
          </th>
          <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
            FF比率（%）
          </th>
          <th
            onClick={() => handleSort("friendsCount")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            相互フォロー人数
            <SortIcon col="friendsCount" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedPostsCount")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            関連動画数
            <SortIcon col="relatedPostsCount" sort={sort} />
          </th>
          {/* 追加: 関連動画のサムネイル */}
          <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
            関連動画サムネイル
          </th>
          <th
            onClick={() => handleSort("relatedAvgPlay")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            平均再生回数
            <SortIcon col="relatedAvgPlay" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedAvgLikes")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            平均いいね数
            <SortIcon col="relatedAvgLikes" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedAvgComments")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            平均コメント数
            <SortIcon col="relatedAvgComments" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedAvgShare")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            共有回数（平均）
            <SortIcon col="relatedAvgShare" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedAvgCollect")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            保存数（平均）
            <SortIcon col="relatedAvgCollect" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("videoCount")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            公開動画数
            <SortIcon col="videoCount" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("heartCount")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            累計いいね獲得数
            <SortIcon col="heartCount" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("avgHeart")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            平均いいね数
            <SortIcon col="avgHeart" sort={sort} />
          </th>
          {/* ライブ配信ルームID 列は削除 */}
        </tr>
      </thead>
    );
  }

  if (platform === "youtube") {
    return (
      <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
        <tr>
          <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap sticky left-0 z-20 bg-[#F9FAFB] w-[80px] min-w-[80px] max-w-[80px]">
            プロフィール画像
          </th>
          <th
            onClick={() => handleSort("fullName")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none sticky left-[80px] z-20 bg-[#F9FAFB] w-[240px] min-w-[240px] max-w-[240px]"
          >
            クリエイター名
            <SortIcon col="fullName" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("username")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            ハンドル名（@あり）
            <SortIcon col="username" sort={sort} />
          </th>
          {/* チャンネルIDはCSVのみ（UIでは非表示） */}
          <th
            onClick={() => handleSort("followersCount")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            登録者数
            <SortIcon col="followersCount" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedPostsCount")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            関連動画数
            <SortIcon col="relatedPostsCount" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("latestRelatedPostAt")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            最新の関連動画投稿日
            <SortIcon col="latestRelatedPostAt" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedAvgPlay")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            平均再生回数
            <SortIcon col="relatedAvgPlay" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedAvgLikes")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            平均高評価数
            <SortIcon col="relatedAvgLikes" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedAvgComments")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            平均コメント数
            <SortIcon col="relatedAvgComments" sort={sort} />
          </th>
          <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
            ハッシュタグ一覧（関連動画）
          </th>
          <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
            検索キーワード
          </th>
        </tr>
      </thead>
    );
  }

  if (platform === "x") {
    return (
      <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
        <tr>
          <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap sticky left-0 z-20 bg-[#F9FAFB] w-[80px] min-w-[80px] max-w-[80px]">
            プロフィール画像
          </th>
          <th
            onClick={() => handleSort("fullName")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none sticky left-[80px] z-20 bg-[#F9FAFB] w-[240px] min-w-[240px] max-w-[240px]"
          >
            クリエイター名（表示名）
            <SortIcon col="fullName" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("username")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            ハンドル名（@あり）
            <SortIcon col="username" sort={sort} />
          </th>
          {/* ユーザーIDはUIでは非表示（CSVに含める） */}
          <th
            onClick={() => handleSort("followersCount")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            フォロワー数
            <SortIcon col="followersCount" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("followsCount")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            フォロー数
            <SortIcon col="followsCount" sort={sort} />
          </th>
          <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
            FF比率
          </th>
          <th
            onClick={() => handleSort("relatedPostsCount")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            関連ポスト数
            <SortIcon col="relatedPostsCount" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("latestRelatedPostAt")}
            className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            最新の関連ポスト日時
            <SortIcon col="latestRelatedPostAt" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedAvgLikes")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            平均いいね数
            <SortIcon col="relatedAvgLikes" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedAvgShare")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            平均リポスト数
            <SortIcon col="relatedAvgShare" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedAvgComments")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            平均返信数
            <SortIcon col="relatedAvgComments" sort={sort} />
          </th>
          <th
            onClick={() => handleSort("relatedAvgPlay")}
            className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
          >
            平均インプレッション数
            <SortIcon col="relatedAvgPlay" sort={sort} />
          </th>
          <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
            ハッシュタグ一覧（関連ポスト）
          </th>
          <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
            検索キーワード
          </th>
        </tr>
      </thead>
    );
  }

  return (
    <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
      <tr>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap sticky left-0 z-20 bg-[#F9FAFB] w-[120px] min-w-[120px] max-w-[120px]">
          アイコン
        </th>
        <th
          onClick={() => handleSort("username")}
          className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none sticky left-[120px] z-20 bg-[#F9FAFB] w-[200px] min-w-[200px] max-w-[200px]"
        >
          クリエイター名
          <SortIcon col="username" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("fullName")}
          className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide cursor-pointer select-none"
        >
          名前
          <SortIcon col="fullName" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("biography")}
          className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide cursor-pointer select-none"
        >
          バイオ
          <SortIcon col="biography" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("externalUrl")}
          className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          外部リンク
          <SortIcon col="externalUrl" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("followersCount")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          フォロワー数
          <SortIcon col="followersCount" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("followsCount")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          フォロー数
          <SortIcon col="followsCount" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("ffRatio")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          FF比率
          <SortIcon col="ffRatio" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("relatedPostsCount")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          関連投稿数
          <SortIcon col="relatedPostsCount" sort={sort} />
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          関連投稿のサムネイル
        </th>
        <th
          onClick={() => handleSort("latestRelatedPostAt")}
          className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          最新の関連投稿日時
          <SortIcon col="latestRelatedPostAt" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("relatedAvgEng")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          関連投稿の平均ENG数
          <SortIcon col="relatedAvgEng" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("relatedAvgEngRate")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          関連投稿の平均ENG率
          <SortIcon col="relatedAvgEngRate" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("relatedAvgLikes")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          関連投稿の平均いいね数
          <SortIcon col="relatedAvgLikes" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("relatedAvgComments")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          関連投稿の平均コメント数
          <SortIcon col="relatedAvgComments" sort={sort} />
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide">
          最近の投稿5件のサムネイル
        </th>
        <th
          onClick={() => handleSort("latestAvgEng")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          最新の投稿の平均ENG
          <SortIcon col="latestAvgEng" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("latestAvgEngRate")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          最新の投稿の平均ENG率
          <SortIcon col="latestAvgEngRate" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("latestAvgLikes")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          最新の投稿の平均いいね数
          <SortIcon col="latestAvgLikes" sort={sort} />
        </th>
        <th
          onClick={() => handleSort("latestAvgComments")}
          className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap cursor-pointer select-none"
        >
          最新の投稿の平均コメント数
          <SortIcon col="latestAvgComments" sort={sort} />
        </th>
      </tr>
    </thead>
  );
}
