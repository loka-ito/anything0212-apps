export function Pagination({
  page,
  totalPages,
  canGoPrev,
  canGoNext,
  onPrev,
  onNext,
  summaryText = "",
}) {
  return (
    <div className="mt-6 flex items-center justify-between gap-3 text-xs text-[#6E6E73]">
      <div>{summaryText || ""}</div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!canGoPrev}
          onClick={onPrev}
          className="h-8 px-3 rounded-[10px] border border-[#D2D2D7] bg-white text-xs text-[#6E6E73] disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#F5F5F7]"
        >
          前へ
        </button>
        <span className="text-[#6E6E73]">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={!canGoNext}
          onClick={onNext}
          className="h-8 px-3 rounded-[10px] border border-[#D2D2D7] bg-white text-xs text-[#6E6E73] disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#F5F5F7]"
        >
          次へ
        </button>
      </div>
    </div>
  );
}
