import { Download } from "lucide-react";

export function SubTabNavigation({
  subTab,
  setSubTab,
  onExportCsv,
  exportDisabled = false,
  hideTabs = false,
}) {
  return (
    <div className="px-0 pb-3 pt-0 flex flex-wrap gap-2 items-center justify-between">
      {hideTabs ? (
        <div />
      ) : (
        <div className="flex gap-2">
          <button
            onClick={() => setSubTab("posts")}
            className={`px-4 py-1.5 rounded-lg border text-sm font-medium ${
              subTab === "posts"
                ? "bg-[#007AFF] text-white border-[#007AFF] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                : "bg-white text-[#3C3C43] border-[#D2D2D7] hover:bg-[#F5F5F7]"
            }`}
          >
            投稿データ
          </button>
          <button
            onClick={() => setSubTab("creators")}
            className={`px-4 py-1.5 rounded-lg border text-sm font-medium ${
              subTab === "creators"
                ? "bg-[#007AFF] text-white border-[#007AFF] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                : "bg-white text-[#3C3C43] border-[#D2D2D7] hover:bg-[#F5F5F7]"
            }`}
          >
            クリエイターデータ
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={onExportCsv}
        disabled={exportDisabled}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#D2D2D7] bg-white text-sm font-medium text-[#3C3C43] hover:bg-[#F5F5F7] disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <Download className="h-4 w-4" />
        CSVダウンロード
      </button>
    </div>
  );
}
