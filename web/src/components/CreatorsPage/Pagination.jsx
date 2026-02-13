export function Pagination({
  totalCount,
  showingFrom,
  showingTo,
  effectivePage,
  totalPages,
  onPrevPage,
  onNextPage,
  className = "",
}) {
  const rootClassName = `flex items-center justify-between gap-3 text-xs text-[#6B7280] ${className}`;

  return (
    <div className={rootClassName}>
      <div>
        {totalCount > 0
          ? `${totalCount}件中 ${showingFrom}〜${showingTo}件を表示`
          : "0件"}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onPrevPage}
          disabled={effectivePage <= 1}
          className="px-3 py-1.5 rounded-md border border-[#E5E7EB] bg-white text-xs disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#F9FAFB]"
        >
          前へ
        </button>
        <span>
          {effectivePage} / {totalPages}
        </span>
        <button
          type="button"
          onClick={onNextPage}
          disabled={effectivePage >= totalPages}
          className="px-3 py-1.5 rounded-md border border-[#E5E7EB] bg-white text-xs disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#F9FAFB]"
        >
          次へ
        </button>
      </div>
    </div>
  );
}
