import { useQuery } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";

const EMPTY_ITEMS = [];
const NUMERIC_RANGE_KEYS = [
  "followersCountMin",
  "followersCountMax",
  "followsCountMin",
  "followsCountMax",
  "ffRatioMin",
  "ffRatioMax",
  "recentPostCountMin",
  "recentPostCountMax",
  "avgLikesRecentMin",
  "avgLikesRecentMax",
  "avgCommentsRecentMin",
  "avgCommentsRecentMax",
  "avgEngRecentMin",
  "avgEngRecentMax",
  "engRateRecentMin",
  "engRateRecentMax",
  "avgViewsRecentMin",
  "avgViewsRecentMax",
  "relatedPostCountMin",
  "relatedPostCountMax",
  "avgLikesRelatedMin",
  "avgLikesRelatedMax",
  "avgCommentsRelatedMin",
  "avgCommentsRelatedMax",
  "avgEngRelatedMin",
  "avgEngRelatedMax",
  "engRateRelatedMin",
  "engRateRelatedMax",
  "avgViewsRelatedMin",
  "avgViewsRelatedMax",
];

function normalizeArchiveFilter(input) {
  const v = String(input || "")
    .trim()
    .toLowerCase();
  if (v === "active" || v === "archived" || v === "all") return v;
  return "active";
}

function normalizeLabelsArray(labels) {
  const arr = Array.isArray(labels) ? labels : [];
  const out = [];
  const seen = new Set();
  for (const x of arr) {
    const v = String(x || "").trim();
    if (!v) continue;
    if (seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

function labelsToCsv(labelsArray) {
  const normalized = normalizeLabelsArray(labelsArray);
  return normalized.join(",");
}

function normalizePositiveIntOrNull(v) {
  const n = Number(String(v || "").trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.trunc(n);
}

function normalizeNumberStringOrEmpty(v) {
  const s = String(v || "").trim();
  if (!s) return "";
  const n = Number(s);
  if (!Number.isFinite(n)) return "";
  return String(n);
}

function normalizeNumericRangeFilters(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const key of NUMERIC_RANGE_KEYS) {
    const normalized = normalizeNumberStringOrEmpty(input[key]);
    if (normalized) out[key] = normalized;
  }
  return out;
}

/**
 * CreatorsPage が期待する shape を守る:
 * { items, total, page, pageSize, isLoading, error }
 *
 * ✅ NEW:
 *  - archiveFilter: "active" | "archived" | "all"
 *  - labels: string[]
 *  - listId: number|null
 *
 * ✅ Legacy (互換):
 *  - archived (boolean or string)
 *  - includeArchived
 *  - label (single string)
 */
export function useCreators({
  page = 1,
  pageSize = 50,
  search = "",
  platform = "all",
  sort = "followers_desc",
  runId,
  numericRangeFilters,

  // NEW preferred
  archiveFilter,
  labels,
  listId,

  // legacy
  archived,
  includeArchived,
  label,
} = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.min(Math.max(Number(pageSize) || 50, 1), 200);

  const safeSearch = String(search || "").trim();
  const safePlatform = String(platform || "all").trim() || "all";
  const safeSort = String(sort || "followers_desc").trim() || "followers_desc";

  // ---- archiveFilter normalize (NEW wins) ----
  let effectiveArchive = "active";
  if (archiveFilter != null) {
    effectiveArchive = normalizeArchiveFilter(archiveFilter);
  } else if (typeof archived === "boolean") {
    effectiveArchive = archived ? "archived" : "active";
  } else if (archived != null) {
    effectiveArchive = normalizeArchiveFilter(archived);
  } else if (includeArchived) {
    effectiveArchive = "all";
  }

  // ---- labels normalize ----
  const effectiveLabelsArray =
    Array.isArray(labels) && labels.length > 0
      ? normalizeLabelsArray(labels)
      : label
        ? normalizeLabelsArray([label])
        : [];

  const labelsCsv = labelsToCsv(effectiveLabelsArray);

  // ---- listId normalize ----
  const effectiveListId =
    listId != null ? normalizePositiveIntOrNull(listId) : null;

  const effectiveRunId =
    runId != null ? normalizePositiveIntOrNull(runId) : null;
  const normalizedNumericRangeFilters =
    normalizeNumericRangeFilters(numericRangeFilters);
  const numericRangeKey = NUMERIC_RANGE_KEYS.map(
    (k) => `${k}:${normalizedNumericRangeFilters[k] || ""}`,
  ).join("|");

  const queryKey = [
    "creators",
    safePage,
    safePageSize,
    safeSearch,
    safePlatform,
    effectiveArchive,
    safeSort,
    labelsCsv,
    effectiveListId || "none",
    effectiveRunId || "none",
    numericRangeKey,
  ];

  const query = useQuery({
    queryKey,
    queryFn: async () => {
      const sp = new URLSearchParams();
      sp.set("page", String(safePage));
      sp.set("pageSize", String(safePageSize));
      if (safeSearch) sp.set("search", safeSearch);
      if (safePlatform && safePlatform !== "all")
        sp.set("platform", safePlatform);
      if (safeSort) sp.set("sort", safeSort);

      // API側の仕様: archived=active|archived|all
      sp.set("archived", String(effectiveArchive));

      // labels は CSV
      if (labelsCsv) sp.set("labels", labelsCsv);

      // listId
      if (effectiveListId) sp.set("listId", String(effectiveListId));

      // runId
      if (effectiveRunId) sp.set("runId", String(effectiveRunId));

      for (const key of NUMERIC_RANGE_KEYS) {
        const value = normalizedNumericRangeFilters[key];
        if (value) sp.set(key, value);
      }

      const res = await apiFetch(`/api/creators?${sp.toString()}`);
      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        const err = new Error(
          json?.error?.message ||
            `creatorsの取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
        err.status = res.status;
        err.code = json?.error?.code || null;
        throw err;
      }

      const data = json.data || {};
      return {
        items: Array.isArray(data.items) ? data.items : EMPTY_ITEMS,
        total: Number(data.total || 0),
        page: Number(data.page || safePage),
        pageSize: Number(data.pageSize || safePageSize),
      };
    },
    keepPreviousData: true,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  // ✅ CreatorsPage互換の shape で返す
  const data = query.data || {};
  return {
    items: Array.isArray(data.items) ? data.items : EMPTY_ITEMS,
    total: Number(data.total || 0),
    page: Number(data.page || safePage),
    pageSize: Number(data.pageSize || safePageSize),
    isLoading: Boolean(query.isLoading),
    error: query.error || null,
  };
}
