// /apps/web/src/hooks/useSearchDebounce.js
import { useEffect } from "react";

export function useSearchDebounce({
  searchInput,
  hydrated,
  setPage,
  setSearch,
  // ✅ 追加：現在のsearch（URL由来でset済みか判定するため）
  search,
}) {
  useEffect(() => {
    if (!hydrated) return;

    const t = window.setTimeout(() => {
      const trimmed = String(searchInput || "").trim();
      const current = String(search || "").trim();

      // ✅ URL初期化で searchInput/search が同じ場合は何もしない
      if (trimmed === current) return;

      setPage(1);
      setSearch(trimmed);
    }, 300);

    return () => window.clearTimeout(t);
  }, [hydrated, searchInput, search, setPage, setSearch]);
}
