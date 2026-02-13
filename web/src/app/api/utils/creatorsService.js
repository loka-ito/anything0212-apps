// /apps/web/src/app/api/utils/creatorsService.js
// ✅ 置き換え可能フル版
// 目的：今回の「止血」＝ creators 一覧/CSVの挙動を"元に戻す"
// - ✅ creators 一覧/CSV は fetch_status が failed/fetching のみ除外する
// - ✅ labels(list) フィルタは現状どおり維持（labels: overlap / listId: WHERE EXISTS）
// - ✅ 既存機能（archived/search/platform/sort/paging/CSV）を壊さない

import sql from "@/app/api/utils/sql";
import { ensureListsSchema } from "../lists/route";

function escapeCsvValue(value) {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (
    str.includes('"') ||
    str.includes(",") ||
    str.includes("\n") ||
    str.includes("\r")
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildProfileUrl(platform, username) {
  const u = String(username || "").trim();
  if (!u) return "";

  switch (String(platform || "").toLowerCase()) {
    case "instagram":
      return `https://www.instagram.com/${u}/`;
    case "tiktok":
      return `https://www.tiktok.com/@${u}`;
    case "youtube":
      return `https://www.youtube.com/@${encodeURIComponent(u)}`;
    case "x":
      return `https://x.com/${u}`;
    default:
      return "";
  }
}

function formatPercentCsvFromRatio(rateRatio, digits = 2) {
  if (rateRatio === null || rateRatio === undefined) return "";
  const n = Number(rateRatio);
  if (!Number.isFinite(n)) return "";
  return `${(n * 100).toFixed(digits)}%`;
}

function formatPercentCsvFromPercent(pct, digits = 2) {
  if (pct === null || pct === undefined) return "";
  const n = Number(pct);
  if (!Number.isFinite(n)) return "";
  return `${n.toFixed(digits)}%`;
}

export async function devSeedCreator({
  workspaceId,
  platform,
  username,
  fullName = "",
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("devSeedCreator: workspaceId is required");
  }

  const p = typeof platform === "string" ? platform.trim() : "";
  const u = typeof username === "string" ? username.trim() : "";
  const fn = typeof fullName === "string" ? fullName.trim() : "";

  if (!p) throw new Error("platform は必須です。");
  if (!u) throw new Error("username は必須です。");

  // partial unique index に ON CONFLICT を直接当てられないので、まず探してから insert
  const existing = await sql(
    `SELECT id, workspace_id, platform, username, full_name
     FROM creators
     WHERE workspace_id = $1
       AND platform = $2
       AND platform_user_id IS NULL
       AND LOWER(username) = LOWER($3)
     LIMIT 1`,
    [wid, p, u],
  );

  if (existing.length) {
    const c = existing[0];
    return {
      action: "existing",
      creator: {
        id: Number(c.id),
        workspaceId: Number(c.workspace_id),
        platform: c.platform,
        username: c.username,
        fullName: c.full_name || null,
      },
    };
  }

  const inserted = await sql(
    `INSERT INTO creators (workspace_id, platform, username, full_name, created_at, updated_at)
     VALUES ($1, $2, $3, $4, now(), now())
     RETURNING id, workspace_id, platform, username, full_name, created_at`,
    [wid, p, u, fn || null],
  );

  const c = inserted[0];
  return {
    action: "inserted",
    creator: {
      id: Number(c.id),
      workspaceId: Number(c.workspace_id),
      platform: c.platform,
      username: c.username,
      fullName: c.full_name || null,
      createdAt: c.created_at,
    },
  };
}

export async function deleteCreatorById({ workspaceId, creatorId }) {
  const wid = Number(workspaceId);
  const cid = Number(creatorId);
  if (!wid || !cid) return { ok: false, deletedCount: 0 };

  const rows = await sql(
    `DELETE FROM creators WHERE id = $1 AND workspace_id = $2 RETURNING id`,
    [cid, wid],
  );

  return { ok: true, deletedCount: Array.isArray(rows) ? rows.length : 0 };
}

export function parseArchivedMode({ archived, includeArchived }) {
  const include = includeArchived === true;
  const archivedRaw = typeof archived === "string" ? archived.trim() : "";

  let archivedMode = "active";
  if (archivedRaw) {
    const m = archivedRaw.toLowerCase();
    if (m === "active" || m === "archived" || m === "all") {
      archivedMode = m;
    }
  } else if (include) {
    archivedMode = "all";
  }

  return archivedMode;
}

function normalizeLabelsCsvParam(raw) {
  const parts = String(raw || "")
    .split(",")
    .map((s) => String(s || "").trim())
    .filter(Boolean);

  const seen = new Set();
  const out = [];
  for (const p of parts) {
    if (seen.has(p)) continue;
    seen.add(p);
    out.push(p);
  }
  return out;
}

function normalizePositiveIntOrNull(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const i = Math.trunc(n);
  if (i <= 0) return null;
  return i;
}

function normalizeFiniteNumberOrNull(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return n;
}

const NUMERIC_RANGE_FILTER_SPECS = [
  {
    minKey: "followersCountMin",
    maxKey: "followersCountMax",
    column: "c.followers_count",
  },
  {
    minKey: "followsCountMin",
    maxKey: "followsCountMax",
    column: "c.follows_count",
  },
  { minKey: "ffRatioMin", maxKey: "ffRatioMax", column: "c.ff_ratio" },
  {
    minKey: "recentPostCountMin",
    maxKey: "recentPostCountMax",
    column: "c.recent_post_count",
  },
  {
    minKey: "avgLikesRecentMin",
    maxKey: "avgLikesRecentMax",
    column: "c.avg_likes_recent",
  },
  {
    minKey: "avgCommentsRecentMin",
    maxKey: "avgCommentsRecentMax",
    column: "c.avg_comments_recent",
  },
  {
    minKey: "avgEngRecentMin",
    maxKey: "avgEngRecentMax",
    column: "c.avg_eng_recent",
  },
  {
    minKey: "engRateRecentMin",
    maxKey: "engRateRecentMax",
    column: "c.eng_rate_recent",
  },
  {
    minKey: "avgViewsRecentMin",
    maxKey: "avgViewsRecentMax",
    column: "c.avg_views_recent",
  },
  {
    minKey: "relatedPostCountMin",
    maxKey: "relatedPostCountMax",
    column: "c.related_post_count",
  },
  {
    minKey: "avgLikesRelatedMin",
    maxKey: "avgLikesRelatedMax",
    column: "c.avg_likes_related",
  },
  {
    minKey: "avgCommentsRelatedMin",
    maxKey: "avgCommentsRelatedMax",
    column: "c.avg_comments_related",
  },
  {
    minKey: "avgEngRelatedMin",
    maxKey: "avgEngRelatedMax",
    column: "c.avg_eng_related",
  },
  {
    minKey: "engRateRelatedMin",
    maxKey: "engRateRelatedMax",
    column: "c.eng_rate_related",
  },
  {
    minKey: "avgViewsRelatedMin",
    maxKey: "avgViewsRelatedMax",
    column: "c.avg_views_related",
  },
];

function appendNumericRangeWhere({
  numericRangeFilters,
  whereClauses,
  values,
  paramStart,
}) {
  let param = Number(paramStart) || 1;
  const input =
    numericRangeFilters && typeof numericRangeFilters === "object"
      ? numericRangeFilters
      : {};

  for (const spec of NUMERIC_RANGE_FILTER_SPECS) {
    const min = normalizeFiniteNumberOrNull(input[spec.minKey]);
    const max = normalizeFiniteNumberOrNull(input[spec.maxKey]);

    if (min !== null) {
      whereClauses.push(`${spec.column} >= $${param}`);
      values.push(min);
      param += 1;
    }
    if (max !== null) {
      whereClauses.push(`${spec.column} <= $${param}`);
      values.push(max);
      param += 1;
    }
  }

  return param;
}

export async function listCreators({
  workspaceId,
  archived = "active",
  includeArchived = false,
  page = 1,
  pageSize = 50,
  search = "",
  platform = "",
  sort = "followers_desc",
  // optional
  labels = "", // csv: "芸能人,インフルエンサー"
  listId = "", // single
  // ✅ NEW (optional): excludeListId - exclude creators already in a given list (DB-level)
  excludeListId = "", // single
  runId = "", // single
  numericRangeFilters = {},
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("listCreators: workspaceId is required");
  }

  await ensureListsSchema();

  const archivedMode = parseArchivedMode({ archived, includeArchived });

  const safePage = Math.max(parseInt(String(page || 1), 10), 1);
  const pageSizeRaw = parseInt(String(pageSize || 50), 10);
  const safePageSize = Math.min(Math.max(pageSizeRaw || 50, 1), 200);
  const offset = (safePage - 1) * safePageSize;

  const s = typeof search === "string" ? search.trim() : "";
  const p = typeof platform === "string" ? platform.trim() : "";
  const so = typeof sort === "string" ? sort.trim() : "followers_desc";

  const normalizedLabels = normalizeLabelsCsvParam(labels);
  const normalizedListId = normalizePositiveIntOrNull(listId);
  const normalizedExcludeListId = normalizePositiveIntOrNull(excludeListId);
  const normalizedRunId = normalizePositiveIntOrNull(runId);

  const whereClauses = [];
  const values = [];
  let param = 1;

  // Always scope by workspace
  whereClauses.push(`c.workspace_id = $${param}`);
  values.push(wid);
  param += 1;

  // 一覧では failed / fetching のみ除外（NULL/成功系は表示）
  whereClauses.push(
    `(c.fetch_status IS NULL OR LOWER(c.fetch_status) NOT IN ('failed', 'fetching'))`,
  );

  if (archivedMode === "active") {
    whereClauses.push("(c.is_archived IS NOT TRUE)");
  } else if (archivedMode === "archived") {
    whereClauses.push("(c.is_archived IS TRUE)");
  }

  if (p) {
    whereClauses.push(`c.platform = $${param}`);
    values.push(p);
    param += 1;
  }

  if (s) {
    whereClauses.push(
      `(LOWER(c.username) LIKE LOWER($${param}) OR LOWER(c.full_name) LIKE LOWER($${param}) OR LOWER(c.bio) LIKE LOWER($${param}))`,
    );
    values.push(`%${s}%`);
    param += 1;
  }

  // labels filter (OR / overlap)
  if (normalizedLabels.length > 0) {
    whereClauses.push(`c.labels && $${param}::text[]`);
    values.push(normalizedLabels);
    param += 1;
  }

  // list filter (single) - use WHERE EXISTS (no join restructure)
  if (normalizedListId) {
    whereClauses.push(
      `EXISTS (
        SELECT 1 FROM list_creators lc
        WHERE lc.creator_id = c.id
          AND lc.workspace_id = $1
          AND lc.list_id = $${param}
      )`,
    );
    values.push(normalizedListId);
    param += 1;
  }

  // ✅ exclude list filter (single) - use NOT EXISTS (no join restructure)
  // Used by "Add creators to list" modal. Ensures ALL creators already in that list
  // are excluded across ALL pages (no paging mismatch).
  if (normalizedExcludeListId) {
    whereClauses.push(
      `NOT EXISTS (
        SELECT 1 FROM list_creators lc_ex
        WHERE lc_ex.creator_id = c.id
          AND lc_ex.workspace_id = $1
          AND lc_ex.list_id = $${param}
      )`,
    );
    values.push(normalizedExcludeListId);
    param += 1;
  }

  if (normalizedRunId) {
    whereClauses.push(
      `EXISTS (
        SELECT 1 FROM run_creators rc
        WHERE rc.creator_id = c.id
          AND rc.workspace_id = $1
          AND rc.run_id = $${param}
      )`,
    );
    values.push(normalizedRunId);
    param += 1;
  }

  param = appendNumericRangeWhere({
    numericRangeFilters,
    whereClauses,
    values,
    paramStart: param,
  });

  const whereSql = whereClauses.length
    ? `WHERE ${whereClauses.join(" AND ")}`
    : "";

  let orderBy;
  switch (so) {
    case "followers_desc":
      orderBy = "c.followers_count DESC NULLS LAST, c.id DESC";
      break;
    case "followers_asc":
      orderBy = "c.followers_count ASC NULLS LAST, c.id DESC";
      break;

    // ✅ following (follows_count)
    case "following_desc":
      orderBy = "c.follows_count DESC NULLS LAST, c.id DESC";
      break;
    case "following_asc":
      orderBy = "c.follows_count ASC NULLS LAST, c.id DESC";
      break;

    // ✅ NEW: "latest" unified sort (IG: latest12, others: recent)
    case "latest_avg_likes_desc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_likes_latest12 ELSE c.avg_likes_recent END) DESC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_likes_asc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_likes_latest12 ELSE c.avg_likes_recent END) ASC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_comments_desc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_comments_latest12 ELSE c.avg_comments_recent END) DESC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_comments_asc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_comments_latest12 ELSE c.avg_comments_recent END) ASC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_eng_desc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_eng_latest12 ELSE c.avg_eng_recent END) DESC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_eng_asc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_eng_latest12 ELSE c.avg_eng_recent END) ASC NULLS LAST, c.id DESC";
      break;
    case "latest_eng_rate_desc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.eng_rate_latest12 ELSE c.eng_rate_recent END) DESC NULLS LAST, c.id DESC";
      break;
    case "latest_eng_rate_asc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.eng_rate_latest12 ELSE c.eng_rate_recent END) ASC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_views_desc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_views_latest12 ELSE c.avg_views_recent END) DESC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_views_asc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_views_latest12 ELSE c.avg_views_recent END) ASC NULLS LAST, c.id DESC";
      break;

    // ✅ related
    case "related_post_count_desc":
      orderBy = "c.related_post_count DESC NULLS LAST, c.id DESC";
      break;
    case "related_post_count_asc":
      orderBy = "c.related_post_count ASC NULLS LAST, c.id DESC";
      break;
    case "related_avg_likes_desc":
      orderBy = "c.avg_likes_related DESC NULLS LAST, c.id DESC";
      break;
    case "related_avg_likes_asc":
      orderBy = "c.avg_likes_related ASC NULLS LAST, c.id DESC";
      break;
    case "related_avg_comments_desc":
      orderBy = "c.avg_comments_related DESC NULLS LAST, c.id DESC";
      break;
    case "related_avg_comments_asc":
      orderBy = "c.avg_comments_related ASC NULLS LAST, c.id DESC";
      break;
    case "related_avg_eng_desc":
      orderBy = "c.avg_eng_related DESC NULLS LAST, c.id DESC";
      break;
    case "related_avg_eng_asc":
      orderBy = "c.avg_eng_related ASC NULLS LAST, c.id DESC";
      break;
    case "related_eng_rate_desc":
      orderBy = "c.eng_rate_related DESC NULLS LAST, c.id DESC";
      break;
    case "related_eng_rate_asc":
      orderBy = "c.eng_rate_related ASC NULLS LAST, c.id DESC";
      break;
    case "related_avg_views_desc":
      orderBy = "c.avg_views_related DESC NULLS LAST, c.id DESC";
      break;
    case "related_avg_views_asc":
      orderBy = "c.avg_views_related ASC NULLS LAST, c.id DESC";
      break;

    case "ff_ratio_desc":
      orderBy = "c.ff_ratio DESC NULLS LAST, c.id DESC";
      break;
    case "ff_ratio_asc":
      orderBy = "c.ff_ratio ASC NULLS LAST, c.id DESC";
      break;
    case "latest_related_posted_desc":
      orderBy = "c.latest_related_posted_at DESC NULLS LAST, c.id DESC";
      break;
    case "eng_rate_related_desc":
      orderBy = "c.eng_rate_related DESC NULLS LAST, c.id DESC";
      break;
    case "list_count_desc":
      orderBy = "COALESCE(lc.list_count, 0) DESC, c.id DESC";
      break;
    case "followers_desc":
    default:
      orderBy = "c.followers_count DESC NULLS LAST, c.id DESC";
      break;
  }

  const [rows, countRows] = await sql.transaction((txn) => [
    txn(
      `WITH list_counts AS (
         SELECT creator_id, COUNT(*) AS list_count
         FROM list_creators
         WHERE workspace_id = $1
         GROUP BY creator_id
       )
       SELECT
         c.id,
         c.platform,
         c.username,
         c.full_name      AS "fullName",
         c.profile_image_url AS "profileImageUrl",
         c.bio,
         c.external_url   AS "externalUrl",
         c.account_type   AS "accountType",
         c.followers_count AS "followersCount",
         c.follows_count   AS "followsCount",
         c.posts_count     AS "postsCount",
         c.last_fetched_at AS "fetchedAt",
         c.ff_ratio        AS "ffRatio",
         c.related_post_count       AS "relatedPostCount",
         c.avg_likes_related        AS "avgLikesRelated",
         c.avg_comments_related     AS "avgCommentsRelated",
         c.avg_eng_related          AS "avgEngRelated",
         c.eng_rate_related         AS "engRateRelated",
         c.avg_views_related        AS "avgViewsRelated",
         c.latest_related_posted_at AS "latestRelatedPostedAt",
         c.has_latest12             AS "hasLatest12",
         c.avg_likes_latest12       AS "avgLikesLatest12",
         c.avg_comments_latest12    AS "avgCommentsLatest12",
         c.avg_eng_latest12         AS "avgEngLatest12",
         c.eng_rate_latest12        AS "engRateLatest12",
         c.avg_views_latest12       AS "avgViewsLatest12",
         c.latest12_fetched_at      AS "latest12FetchedAt",
         c.labels,
         c.note,
         c.is_archived  AS "isArchived",
         c.created_at   AS "createdAt",
         c.updated_at   AS "updatedAt",
         COALESCE(lc.list_count, 0) AS "listCount",
         c.fetch_status AS "fetchStatus",
         c.fetch_error AS "fetchError",
         c.fetch_attempts AS "fetchAttempts",
         c.fetch_started_at AS "fetchStartedAt",
         c.fetch_completed_at AS "fetchCompletedAt"
       FROM creators c
       LEFT JOIN list_counts lc ON lc.creator_id = c.id
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT ${safePageSize} OFFSET ${offset}`,
      values,
    ),
    txn(
      `SELECT COUNT(*)::bigint AS count
       FROM creators c
       ${whereSql}`,
      values,
    ),
  ]);

  const total = countRows?.[0]?.count || 0n;

  return {
    items: rows,
    total: Number(total),
    page: safePage,
    pageSize: safePageSize,
  };
}

export async function exportCreatorsCsv({
  workspaceId,
  archived = "active",
  includeArchived = false,
  search = "",
  platform = "",
  sort = "followers_desc",
  // optional
  labels = "", // csv
  listId = "", // single
  // ✅ NEW (optional): excludeListId
  excludeListId = "", // single
  runId = "", // single
  numericRangeFilters = {},
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("exportCreatorsCsv: workspaceId is required");
  }

  await ensureListsSchema();

  const archivedMode = parseArchivedMode({ archived, includeArchived });

  const s = typeof search === "string" ? search.trim() : "";
  const p = typeof platform === "string" ? platform.trim() : "";
  const so = typeof sort === "string" ? sort.trim() : "followers_desc";

  const normalizedLabels = normalizeLabelsCsvParam(labels);
  const normalizedListId = normalizePositiveIntOrNull(listId);
  const normalizedExcludeListId = normalizePositiveIntOrNull(excludeListId);
  const normalizedRunId = normalizePositiveIntOrNull(runId);

  const whereClauses = [];
  const values = [wid];
  let param = 2;

  whereClauses.push(`c.workspace_id = $1`);

  // 一覧CSVでは failed / fetching のみ除外（NULL/成功系は出力）
  whereClauses.push(
    `(c.fetch_status IS NULL OR LOWER(c.fetch_status) NOT IN ('failed', 'fetching'))`,
  );

  if (archivedMode === "active") {
    whereClauses.push("(c.is_archived IS NOT TRUE)");
  } else if (archivedMode === "archived") {
    whereClauses.push("(c.is_archived IS TRUE)");
  }

  if (p) {
    whereClauses.push(`c.platform = $${param}`);
    values.push(p);
    param += 1;
  }

  if (s) {
    whereClauses.push(
      `(LOWER(c.username) LIKE LOWER($${param}) OR LOWER(c.full_name) LIKE LOWER($${param}) OR LOWER(c.bio) LIKE LOWER($${param}))`,
    );
    values.push(`%${s}%`);
    param += 1;
  }

  if (normalizedLabels.length > 0) {
    whereClauses.push(`c.labels && $${param}::text[]`);
    values.push(normalizedLabels);
    param += 1;
  }

  if (normalizedListId) {
    whereClauses.push(
      `EXISTS (
        SELECT 1 FROM list_creators lc
        WHERE lc.creator_id = c.id
          AND lc.workspace_id = $1
          AND lc.list_id = $${param}
      )`,
    );
    values.push(normalizedListId);
    param += 1;
  }

  if (normalizedExcludeListId) {
    whereClauses.push(
      `NOT EXISTS (
        SELECT 1 FROM list_creators lc_ex
        WHERE lc_ex.creator_id = c.id
          AND lc_ex.workspace_id = $1
          AND lc_ex.list_id = $${param}
      )`,
    );
    values.push(normalizedExcludeListId);
    param += 1;
  }

  if (normalizedRunId) {
    whereClauses.push(
      `EXISTS (
        SELECT 1 FROM run_creators rc
        WHERE rc.creator_id = c.id
          AND rc.workspace_id = $1
          AND rc.run_id = $${param}
      )`,
    );
    values.push(normalizedRunId);
    param += 1;
  }

  param = appendNumericRangeWhere({
    numericRangeFilters,
    whereClauses,
    values,
    paramStart: param,
  });

  const whereSql = whereClauses.length
    ? `WHERE ${whereClauses.join(" AND ")}`
    : "";

  let orderBy;
  switch (so) {
    case "followers_desc":
      orderBy = "c.followers_count DESC NULLS LAST, c.id DESC";
      break;
    case "followers_asc":
      orderBy = "c.followers_count ASC NULLS LAST, c.id DESC";
      break;

    // ✅ following (follows_count)
    case "following_desc":
      orderBy = "c.follows_count DESC NULLS LAST, c.id DESC";
      break;
    case "following_asc":
      orderBy = "c.follows_count ASC NULLS LAST, c.id DESC";
      break;

    // ✅ unified "latest" sort (IG: latest12, others: recent)
    case "latest_avg_likes_desc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_likes_latest12 ELSE c.avg_likes_recent END) DESC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_likes_asc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_likes_latest12 ELSE c.avg_likes_recent END) ASC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_comments_desc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_comments_latest12 ELSE c.avg_comments_recent END) DESC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_comments_asc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_comments_latest12 ELSE c.avg_comments_recent END) ASC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_eng_desc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_eng_latest12 ELSE c.avg_eng_recent END) DESC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_eng_asc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_eng_latest12 ELSE c.avg_eng_recent END) ASC NULLS LAST, c.id DESC";
      break;
    case "latest_eng_rate_desc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.eng_rate_latest12 ELSE c.eng_rate_recent END) DESC NULLS LAST, c.id DESC";
      break;
    case "latest_eng_rate_asc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.eng_rate_latest12 ELSE c.eng_rate_recent END) ASC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_views_desc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_views_latest12 ELSE c.avg_views_recent END) DESC NULLS LAST, c.id DESC";
      break;
    case "latest_avg_views_asc":
      orderBy =
        "(CASE WHEN c.platform = 'instagram' THEN c.avg_views_latest12 ELSE c.avg_views_recent END) ASC NULLS LAST, c.id DESC";
      break;

    // ✅ related
    case "related_post_count_desc":
      orderBy = "c.related_post_count DESC NULLS LAST, c.id DESC";
      break;
    case "related_post_count_asc":
      orderBy = "c.related_post_count ASC NULLS LAST, c.id DESC";
      break;
    case "related_avg_likes_desc":
      orderBy = "c.avg_likes_related DESC NULLS LAST, c.id DESC";
      break;
    case "related_avg_likes_asc":
      orderBy = "c.avg_likes_related ASC NULLS LAST, c.id DESC";
      break;
    case "related_avg_comments_desc":
      orderBy = "c.avg_comments_related DESC NULLS LAST, c.id DESC";
      break;
    case "related_avg_comments_asc":
      orderBy = "c.avg_comments_related ASC NULLS LAST, c.id DESC";
      break;
    case "related_avg_eng_desc":
      orderBy = "c.avg_eng_related DESC NULLS LAST, c.id DESC";
      break;
    case "related_avg_eng_asc":
      orderBy = "c.avg_eng_related ASC NULLS LAST, c.id DESC";
      break;
    case "related_eng_rate_desc":
      orderBy = "c.eng_rate_related DESC NULLS LAST, c.id DESC";
      break;
    case "related_eng_rate_asc":
      orderBy = "c.eng_rate_related ASC NULLS LAST, c.id DESC";
      break;
    case "related_avg_views_desc":
      orderBy = "c.avg_views_related DESC NULLS LAST, c.id DESC";
      break;
    case "related_avg_views_asc":
      orderBy = "c.avg_views_related ASC NULLS LAST, c.id DESC";
      break;

    case "ff_ratio_desc":
      orderBy = "c.ff_ratio DESC NULLS LAST, c.id DESC";
      break;
    case "ff_ratio_asc":
      orderBy = "c.ff_ratio ASC NULLS LAST, c.id DESC";
      break;
    case "latest_related_posted_desc":
      orderBy = "c.latest_related_posted_at DESC NULLS LAST, c.id DESC";
      break;
    case "eng_rate_related_desc":
      orderBy = "c.eng_rate_related DESC NULLS LAST, c.id DESC";
      break;
    case "list_count_desc":
      orderBy = "COALESCE(lc.list_count, 0) DESC, c.id DESC";
      break;
    case "followers_desc":
    default:
      orderBy = "c.followers_count DESC NULLS LAST, c.id DESC";
      break;
  }

  const MAX_EXPORT_ROWS = 5000;

  const rows = await sql(
    `WITH list_counts AS (
       SELECT creator_id, COUNT(*) AS list_count
       FROM list_creators
       WHERE workspace_id = $1
       GROUP BY creator_id
     )
     SELECT
       c.id,
       c.platform,
       c.username,
       c.full_name      AS "fullName",
       c.profile_image_url AS "profileImageUrl",
       c.bio,
       c.external_url   AS "externalUrl",
       c.account_type   AS "accountType",
       c.followers_count AS "followersCount",
       c.follows_count   AS "followsCount",
       c.ff_ratio        AS "ffRatio",
       c.related_post_count       AS "relatedPostCount",
       c.avg_likes_related        AS "avgLikesRelated",
       c.avg_comments_related     AS "avgCommentsRelated",
       c.avg_eng_related          AS "avgEngRelated",
       c.eng_rate_related         AS "engRateRelated",
       c.avg_views_related        AS "avgViewsRelated",
       c.latest_related_posted_at AS "latestRelatedPostedAt",
       c.has_latest12             AS "hasLatest12",
       c.avg_likes_latest12       AS "avgLikesLatest12",
       c.avg_comments_latest12    AS "avgCommentsLatest12",
       c.avg_eng_latest12         AS "avgEngLatest12",
       c.eng_rate_latest12        AS "engRateLatest12",
       c.avg_views_latest12       AS "avgViewsLatest12",
       c.latest12_fetched_at      AS "latest12FetchedAt",
       c.labels,
       c.note,
       c.is_archived  AS "isArchived",
       c.created_at   AS "createdAt",
       c.updated_at   AS "updatedAt",
       COALESCE(lc.list_count, 0) AS "listCount"
     FROM creators c
     LEFT JOIN list_counts lc ON lc.creator_id = c.id
     ${whereSql}
     ORDER BY ${orderBy}
     LIMIT ${MAX_EXPORT_ROWS}`,
    values,
  );

  const headers = [
    "creator_id",
    "platform",
    "creator_name",
    "username",
    "icon_url",
    "profile_url",
    "bio",
    "external_link",
    "account_type",
    "followers",
    "following",
    "ff_ratio",
    "related_post_count",
    "avg_likes_related",
    "avg_comments_related",
    "avg_eng_related",
    "eng_rate_related",
    "avg_views_related",
    "latest_related_posted_at",
    "has_latest12",
    "avg_likes_latest12",
    "avg_comments_latest12",
    "avg_eng_latest12",
    "eng_rate_latest12",
    "avg_views_latest12",
    "latest12_fetched_at",
    "labels",
    "note",
    "list_count",
    "is_archived",
    "updated_at",
    "created_at",
  ];

  const lines = rows.map((r) => {
    const labelsOut = Array.isArray(r.labels) ? r.labels.join(" ") : "";
    const displayName = r.fullName || r.username || "";
    const profileUrl = buildProfileUrl(r.platform, r.username);

    return [
      escapeCsvValue(r.id),
      escapeCsvValue(r.platform || ""),
      escapeCsvValue(displayName),
      escapeCsvValue(r.username || ""),
      escapeCsvValue(r.profileImageUrl || ""),
      escapeCsvValue(profileUrl),
      escapeCsvValue(r.bio || ""),
      escapeCsvValue(r.externalUrl || ""),
      escapeCsvValue(r.accountType || ""),
      escapeCsvValue(r.followersCount ?? ""),
      escapeCsvValue(r.followsCount ?? ""),
      escapeCsvValue(formatPercentCsvFromPercent(r.ffRatio, 2)),
      escapeCsvValue(r.relatedPostCount ?? ""),
      escapeCsvValue(r.avgLikesRelated ?? ""),
      escapeCsvValue(r.avgCommentsRelated ?? ""),
      escapeCsvValue(r.avgEngRelated ?? ""),
      escapeCsvValue(formatPercentCsvFromRatio(r.engRateRelated, 2)),
      escapeCsvValue(r.avgViewsRelated ?? ""),
      escapeCsvValue(r.latestRelatedPostedAt || ""),
      escapeCsvValue(r.hasLatest12 ? "はい" : "いいえ"),
      escapeCsvValue(r.avgLikesLatest12 ?? ""),
      escapeCsvValue(r.avgCommentsLatest12 ?? ""),
      escapeCsvValue(r.avgEngLatest12 ?? ""),
      escapeCsvValue(formatPercentCsvFromRatio(r.engRateLatest12, 2)),
      escapeCsvValue(r.avgViewsLatest12 ?? ""),
      escapeCsvValue(r.latest12FetchedAt || ""),
      escapeCsvValue(labelsOut),
      escapeCsvValue(r.note || ""),
      escapeCsvValue(r.listCount ?? ""),
      escapeCsvValue(r.isArchived ? "はい" : "いいえ"),
      escapeCsvValue(r.updatedAt || ""),
      escapeCsvValue(r.createdAt || ""),
    ].join(",");
  });

  const csvContent = [headers.join(","), ...lines].join("\n");
  const filename = `creators_export_${Date.now()}.csv`;

  const returnedCount = rows.length;
  const truncated = returnedCount >= MAX_EXPORT_ROWS ? "1" : "0";

  return {
    csvContent,
    filename,
    meta: {
      limit: MAX_EXPORT_ROWS,
      returned: returnedCount,
      truncated,
    },
  };
}
