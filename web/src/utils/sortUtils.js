// /apps/web/src/utils/sortUtils.js
// Shared sort helpers for server-sorted tables.
//
// Design:
// - UI state holds a single `sort` string (e.g. "followers_desc") or null (unsorted).
// - TableHeader only reports `columnKey`; it does NOT own sort-cycle logic.
// - Sort-cycle: unsorted -> desc -> asc -> unsorted

export const COLUMN_KEY_TO_SORT_BASE = {
  // creators core
  followers: "followers",
  ffRatio: "ff_ratio",
  following: "following",
  // latest (unified: IG uses latest12 fields, others use recent fields) via CASE on server
  latestAvgLikes: "latest_avg_likes",
  latestAvgComments: "latest_avg_comments",
  latestAvgEng: "latest_avg_eng",
  latestEngRate: "latest_eng_rate",
  latestAvgViews: "latest_avg_views",

  // related
  relatedPostCount: "related_post_count",
  relatedAvgLikes: "related_avg_likes",
  relatedAvgComments: "related_avg_comments",
  relatedAvgEng: "related_avg_eng",
  relatedEngRate: "related_eng_rate",
  relatedAvgViews: "related_avg_views",
};

// ✅ 逆引き（sortBase -> columnKey）をMap化して確実に
const SORT_BASE_TO_COLUMN_KEY = Object.entries(COLUMN_KEY_TO_SORT_BASE).reduce(
  (acc, [columnKey, sortBase]) => {
    acc[String(sortBase)] = String(columnKey);
    return acc;
  },
  {},
);

/**
 * ✅ Robust parse:
 * - trims
 * - lowercases direction
 * - accepts:
 *    - "followers_desc" (recommended)
 *    - "followers_asc"
 *    - "followers-desc" / "followers-asc"
 *    - "-followers" (=> desc) / "+followers" (=> asc)
 * - strips trailing commas and whitespace artifacts
 */
export function parseSort(sort) {
  const raw = typeof sort === "string" ? sort.trim() : "";
  if (!raw) return { base: null, direction: null };

  // remove common trailing artifacts (e.g. "followers_desc," or "followers_desc;")
  const s = raw.replace(/[,\s;]+$/g, "");

  // 1) Standard: base_(asc|desc)
  {
    const m = s.match(/^(.+?)_(asc|desc)$/i);
    if (m) {
      const base = m[1] ? String(m[1]) : null;
      const direction = m[2] ? String(m[2]).toLowerCase() : null;
      if (base && (direction === "asc" || direction === "desc")) {
        return { base, direction };
      }
    }
  }

  // 2) Hyphen: base-(asc|desc)
  {
    const m = s.match(/^(.+?)-(asc|desc)$/i);
    if (m) {
      const base = m[1] ? String(m[1]) : null;
      const direction = m[2] ? String(m[2]).toLowerCase() : null;
      if (base && (direction === "asc" || direction === "desc")) {
        return { base, direction };
      }
    }
  }

  // 3) Prefix sign: -base (desc) / +base (asc)
  {
    const m = s.match(/^([+-])(.+)$/);
    if (m) {
      const sign = m[1];
      const base = m[2] ? String(m[2]) : null;
      const direction = sign === "-" ? "desc" : "asc";
      if (base) return { base, direction };
    }
  }

  return { base: null, direction: null };
}

export function nextSortCycle(currentSort, clickedColumnKey) {
  const base = COLUMN_KEY_TO_SORT_BASE[String(clickedColumnKey || "")];
  if (!base) {
    // Unsupported columnKey => no-op
    return currentSort ?? null;
  }

  const { base: currentBase, direction: currentDir } = parseSort(currentSort);

  // Different column (or invalid current) => start with DESC
  if (currentBase !== base) {
    return `${base}_desc`;
  }

  // Same column: unsorted -> desc -> asc -> unsorted
  if (currentDir === "desc") return `${base}_asc`;
  if (currentDir === "asc") return null;

  // currentDir is null but base matches => treat as unsorted -> desc
  return `${base}_desc`;
}

export function sortStringToColumnKey(sort) {
  const { base } = parseSort(sort);
  if (!base) return null;
  return SORT_BASE_TO_COLUMN_KEY[String(base)] ?? null;
}
