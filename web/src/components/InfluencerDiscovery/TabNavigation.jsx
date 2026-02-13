import { History as HistoryIcon, RotateCcw } from "lucide-react";

export function TabNavigation({ activeTab, setActiveTab, showReset, onReset }) {
  return (
    <div className="flex items-center justify-between mb-6">
      {/* Left: tabs */}
      <div className="flex gap-2">
        <button
          onClick={() => setActiveTab("search")}
          className={`px-4 py-2 rounded-lg border text-sm font-medium ${
            activeTab === "search"
              ? "bg-[#2563EB] text-white border-[#2563EB]"
              : "bg-white text-[#6B7280] border-[#E5E7EB] hover:bg-[#F9FAFB]"
          }`}
        >
          検索
        </button>
        <button
          onClick={() => setActiveTab("history")}
          className={`px-4 py-2 rounded-lg border text-sm font-medium flex items-center gap-2 ${
            activeTab === "history"
              ? "bg-[#2563EB] text-white border-[#2563EB]"
              : "bg-white text-[#6B7280] border-[#E5E7EB] hover:bg-[#F9FAFB]"
          }`}
        >
          <HistoryIcon className="w-4 h-4" /> 検索履歴
        </button>
      </div>

      {/* Right: reset button (only when results are locked) */}
      {showReset ? (
        <button
          onClick={onReset}
          className="px-3 py-2 rounded-lg border text-sm font-medium flex items-center gap-2 bg-white text-[#DC2626] border-[#FCA5A5] hover:bg-[#FEF2F2]"
          title="検索結果をクリアして新しい検索を開始する"
        >
          <RotateCcw className="w-4 h-4" /> 検索リセット
        </button>
      ) : (
        <div />
      )}
    </div>
  );
}
