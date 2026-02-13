import { formatIntOrDash } from "@/utils/creatorProfileFormatters";

export function ArchiveConfirmModal({
  isArchived,
  showArchiveConfirm,
  setShowArchiveConfirm,
  archiveMutation,
  canShowArchiveCounts,
  relatedPostCount,
  latest12Count,
  latestHas,
  isInstagram,
}) {
  if (!showArchiveConfirm) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-[2px]"
        onClick={() => setShowArchiveConfirm(false)}
      />
      <div className="relative w-[92vw] max-w-[520px] bg-white border border-[#E5E5EA] rounded-2xl shadow-2xl p-5">
        <div className="text-base font-semibold text-[#1C1C1E]">
          {isArchived ? "アーカイブ解除" : "クリエイターをアーカイブ"}
        </div>
        <div className="mt-1 text-xs text-[#6E6E73]">
          関連投稿 / Latest12 / List
          などのデータは削除されません（状態のみ変更）。
        </div>

        <div className="mt-4 bg-[#F2F2F7] border border-[#E5E5EA] rounded-xl p-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#6E6E73]">
              {isInstagram ? "関連投稿件数" : "直近投稿件数"}
            </span>
            <span className="text-[#1C1C1E] font-medium">
              {canShowArchiveCounts ? formatIntOrDash(relatedPostCount) : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between mt-1">
            <span className="text-[#6E6E73]">Latest12件数</span>
            <span className="text-[#1C1C1E] font-medium">
              {latestHas
                ? canShowArchiveCounts
                  ? formatIntOrDash(latest12Count)
                  : "—"
                : "未取得"}
            </span>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setShowArchiveConfirm(false)}
            className="px-4 py-2 text-xs rounded-lg border border-[#D1D1D6] bg-white hover:bg-[#F2F2F7]"
          >
            キャンセル
          </button>
          <button
            type="button"
            disabled={archiveMutation.isPending}
            onClick={() => {
              const nextArchived = !isArchived;
              archiveMutation.mutate({ nextArchived });
              setShowArchiveConfirm(false);
            }}
            className={`px-4 py-2 text-xs rounded-lg border ${
              isArchived
                ? "border-[#007AFF] bg-[#007AFF] text-white hover:bg-[#0A84FF]"
                : "border-[#FF3B30] bg-[#FF3B30] text-white hover:bg-[#FF453A]"
            } disabled:opacity-60`}
          >
            {isArchived ? "解除する" : "アーカイブする"}
          </button>
        </div>
      </div>
    </div>
  );
}
