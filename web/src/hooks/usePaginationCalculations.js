import { useMemo } from "react";

export function usePaginationCalculations({
  currentPage,
  page,
  currentPageSize,
  pageSize,
  total,
}) {
  const effectivePage = currentPage || page;
  const effectivePageSize = currentPageSize || pageSize;
  const totalCount = typeof total === "number" ? total : 0;

  const totalPages = useMemo(() => {
    if (!effectivePageSize) return 1;
    const raw = Math.ceil(totalCount / effectivePageSize) || 1;
    return raw < 1 ? 1 : raw;
  }, [totalCount, effectivePageSize]);

  const showingFrom = useMemo(() => {
    if (!totalCount) return 0;
    return (effectivePage - 1) * effectivePageSize + 1;
  }, [effectivePage, effectivePageSize, totalCount]);

  const showingTo = useMemo(() => {
    if (!totalCount) return 0;
    const last = effectivePage * effectivePageSize;
    return last > totalCount ? totalCount : last;
  }, [effectivePage, effectivePageSize, totalCount]);

  return {
    effectivePage,
    effectivePageSize,
    totalCount,
    totalPages,
    showingFrom,
    showingTo,
  };
}
