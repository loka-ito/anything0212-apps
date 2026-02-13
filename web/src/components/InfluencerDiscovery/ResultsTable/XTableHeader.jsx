export function XTableHeader() {
  return (
    <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
      <tr>
        {/* 1. 投稿（サムネ＋リンク） */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿
        </th>
        {/* 2. 投稿日時 */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿日時
        </th>
        {/* 3. 投稿本文 */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿本文
        </th>
        {/* 4-8 数値系 */}
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          いいね数
        </th>
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          リポスト数
        </th>
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          返信数
        </th>
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          引用数
        </th>
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          インプレッション数
        </th>
        {/* 9. ハッシュタグ */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          ハッシュタグ
        </th>
        {/* 10. メンション一覧 */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          メンション一覧
        </th>
        {/* 11. 外部リンク */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          外部リンク
        </th>
        {/* 12. 本文言語 */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          本文言語
        </th>
        {/* 13. 投稿入力値（末尾） */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿入力値
        </th>
        {/* 14-16 投稿者情報 */}
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿者プロフィール画像
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿者名（表示名）
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          ハンドル名（@あり）
        </th>
      </tr>
    </thead>
  );
}
