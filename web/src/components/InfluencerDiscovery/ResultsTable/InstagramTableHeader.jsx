export function InstagramTableHeader({ col1Width, col2Width }) {
  return (
    <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
      <tr>
        <th
          className={`px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap sticky left-0 z-20 bg-[#F9FAFB] ${col1Width}`}
        >
          サムネイル/URL
        </th>
        <th
          className={`px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap sticky left-[220px] z-20 bg-[#F9FAFB] ${col2Width}`}
        >
          投稿者
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿本文
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          投稿日
        </th>
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          いいね
        </th>
        <th className="px-4 py-3 text-right text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          コメント
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          ハッシュタグ
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          メンション
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          タグ付け
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          位置情報
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          タイプ
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          フォーマット
        </th>
        <th className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] uppercase tracking-wide whitespace-nowrap">
          広告
        </th>
      </tr>
    </thead>
  );
}
