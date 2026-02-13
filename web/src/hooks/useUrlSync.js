// /apps/web/src/hooks/useUrlSync.js
import { useEffect } from "react";

export function useUrlSync({
  hydrated,
  setHydrated,
  setPage,
  setPageSize,
  setSort,
  setPlatformFilter,
  setSearchInput,
  setSearch,
  setArchiveFilter,
  page,
  pageSize,
  sort,
  archiveFilter,
  platformFilter,
  search,
}) {
  // URLクエリ → state 初期化（1回だけ）
  useEffect(() => {
    if (typeof window === "undefined") return;

    const sp = new URLSearchParams(window.location.search);

    const qPage = Number(sp.get("page") || "1");
    const qPageSize = Number(sp.get("pageSize") || "50");
    const qSort = sp.get("sort") || "followers_desc";

    // backward compat: includeArchived=true means archived=all
    const qIncludeArchived = sp.get("includeArchived") === "true";
    const qArchived = String(sp.get("archived") || "").trim();

    const qPlatform = sp.get("platform") || "all";
    const qSearch = sp.get("search") || "";

    if (Number.isFinite(qPage) && qPage > 0) setPage(Math.trunc(qPage));
    if (Number.isFinite(qPageSize) && qPageSize > 0) {
      const safeSize = Math.min(Math.max(Math.trunc(qPageSize), 1), 200);
      setPageSize(safeSize);
    }

    setSort(String(qSort));
    setPlatformFilter(String(qPlatform));

    const trimmedSearch = String(qSearch).trim();
    setSearchInput(trimmedSearch);
    setSearch(trimmedSearch);

    let nextArchived = "active";
    const m = qArchived.toLowerCase();
    if (m === "active" || m === "archived" || m === "all") {
      nextArchived = m;
    } else if (qIncludeArchived) {
      nextArchived = "all";
    }
    setArchiveFilter(nextArchived);

    setHydrated(true);
  }, [
    setPage,
    setPageSize,
    setSort,
    setPlatformFilter,
    setSearchInput,
    setSearch,
    setArchiveFilter,
    setHydrated,
  ]);

  // state → URLクエリ 反映
  useEffect(() => {
    if (!hydrated) return;
    if (typeof window === "undefined") return;

    // ✅ Preserve non-managed query params (e.g. labels/listId)
    const sp = new URLSearchParams(window.location.search || "");

    // ✅ managed keys only
    sp.set("page", String(page));
    sp.set("pageSize", String(pageSize));

    // ✅ allow "unsorted" (sort=null) by removing the sort param
    if (sort) {
      sp.set("sort", String(sort));
    } else {
      sp.delete("sort");
    }

    sp.set("archived", String(archiveFilter || "active"));

    // legacy param should not stick around
    sp.delete("includeArchived");

    if (platformFilter && platformFilter !== "all") {
      sp.set("platform", platformFilter);
    } else {
      sp.delete("platform");
    }

    if (search) {
      sp.set("search", search);
    } else {
      sp.delete("search");
    }

    const qs = sp.toString();
    const newUrl = qs
      ? `${window.location.pathname}?${qs}`
      : window.location.pathname;

    window.history.replaceState(null, "", newUrl);
    window.dispatchEvent(new Event("ulka:navigate"));
  }, [hydrated, page, pageSize, sort, archiveFilter, platformFilter, search]);
}
