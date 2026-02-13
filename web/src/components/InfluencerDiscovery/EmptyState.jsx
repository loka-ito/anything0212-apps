export function EmptyState({ searchValue }) {
  return (
    <div className="bg-white rounded-xl border border-[#E5E7EB] shadow-sm p-12">
      <div className="flex flex-col items-center text-center space-y-4">
        <div className="flex items-center -space-x-3">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#F59E0B] to-[#D97706] ring-2 ring-white flex items-center justify-center relative z-30">
            <span className="text-white text-sm font-medium">A</span>
          </div>
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#8B5CF6] to-[#7C3AED] ring-2 ring-white flex items-center justify-center relative z-20">
            <span className="text-white text-sm font-medium">B</span>
          </div>
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#10B981] to-[#059669] ring-2 ring-white flex items-center justify-center relative z-10">
            <span className="text-white text-sm font-medium">C</span>
          </div>
        </div>
        <h2 className="text-base font-medium text-[#111827]">
          投稿が見つかりませんでした
        </h2>
        <p className="text-sm text-[#6B7280] leading-5 max-w-sm">
          「{searchValue}
          」に関連する投稿が見つかりませんでした。別のキーワードで検索してください。
        </p>
      </div>
    </div>
  );
}
