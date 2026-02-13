export function TikTokTableHeader() {
  return (
    <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
      <tr>
        {/* 投稿IDと投稿者ユーザーIDはCSVのみ。UIでは非表示 */}
        {/* 動画 */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          動画
        </th>
        {/* 動画URL列は削除（動画セルのリンクと重複するため） */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿日時
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿本文
        </th>
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          再生回数
        </th>
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          いいね数
        </th>
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          コメント数
        </th>
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          共有回数
        </th>
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          保存数
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          スライドショー
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          スポンサー
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          メンション一覧
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          ハッシュタグ
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          本文言語
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿入力値
        </th>
        {/* プロフィール画像（URLではなく画像表示） */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          プロフィール画像
        </th>
        {/* ユーザー名（プロフィールURLへリンク） */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿者ユーザー名
        </th>
        {/* 投稿者ニックネーム → ユーザーネーム */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          ユーザーネーム
        </th>
      </tr>
    </thead>
  );
}
