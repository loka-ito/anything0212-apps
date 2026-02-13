import { Download } from "lucide-react";

export function ResultsTableHeader({
  filteredCount,
  totalCount,
  showFilters,
  onToggleFilters,
  onExport,
}) {
  return (
    <div className="p-6 border-b border-[#E5E7EB] flex items-center justify-between gap-3 flex-wrap">
      <h2 className="text-lg font-semibold text-[#111827]">
        検索結果 ({filteredCount}/{totalCount}件の投稿)
      </h2>
      <div className="flex items-center gap-2">
        <button
          onClick={onToggleFilters}
          className="px-3 py-2 text-sm rounded-lg border border-[#E5E7EB] text-[#374151] bg-white hover:bg-[#F9FAFB]"
        >
          🔍 フィルター{showFilters ? "を隠す" : "を表示"}
        </button>
        <button
          onClick={onExport}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#2563EB] hover:bg-[#EFF6FF] rounded-lg transition-colors"
        >
          <Download className="w-4 h-4" strokeWidth={2} />
          CSVエクスポート
        </button>
      </div>
    </div>
  );
}
