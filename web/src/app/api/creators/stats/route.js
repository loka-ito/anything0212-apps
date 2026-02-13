import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

function parseIds(searchParams) {
  const raw = (searchParams.get("ids") || "").trim();
  if (!raw) return [];

  const parts = raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  const ids = [];
  for (const p of parts) {
    const n = Number(p);
    if (Number.isFinite(n) && n > 0) {
      ids.push(Math.trunc(n));
    }
  }

  return Array.from(new Set(ids));
}

// GET /api/creators/stats?ids=1,2,3
// Phase 2-2: return per-creator aggregates for related(run_posts) and latest12(latest12_posts).
//
// ✅ Source of truth:
// - creators の集計列を正とする（表示・ソート統一）
// - latest12 の postCount / latestPostedAt は latest12_posts から補完
export async function GET(request) {
  const ctx = await requireWorkspaceContext(request, {
    strict: true,
    requireEmailVerified: false,
  });
  if (!ctx.ok) return ctx.response;
  const workspaceId = ctx.workspaceId;

  try {
    const { searchParams } = new URL(request.url);
    const ids = parseIds(searchParams);

    if (ids.length === 0) {
      return Response.json({ success: true, data: { items: {} } });
    }

    if (ids.length > 200) {
      return Response.json(
        {
          success: false,
          error: {
            code: "TOO_MANY_IDS",
            message: "ids が多すぎます（最大200件）",
          },
        },
        { status: 400 },
      );
    }

    const creatorRows = await sql(
      `SELECT
         id,
         followers_count,
         related_post_count,
         avg_likes_related,
         avg_comments_related,
         avg_eng_related,
         eng_rate_related,
         avg_views_related,
         latest_related_posted_at,
         recent_post_count,
         avg_likes_recent,
         avg_comments_recent,
         avg_eng_recent,
         eng_rate_recent,
         avg_views_recent,
         latest_recent_posted_at,
         avg_likes_latest12,
         avg_comments_latest12,
         avg_eng_latest12,
         eng_rate_latest12,
         avg_views_latest12
       FROM creators
       WHERE id = ANY($1)
         AND workspace_id = $2`,
      [ids, workspaceId],
    );

    const latest12Counts = await sql(
      `SELECT
         lp.creator_id,
         COUNT(*)::bigint AS post_count,
         MAX(post_date) AS latest_posted_at
       FROM latest12_posts lp
       INNER JOIN creators c ON c.id = lp.creator_id
       WHERE lp.creator_id = ANY($1)
         AND c.workspace_id = $2
       GROUP BY lp.creator_id`,
      [ids, workspaceId],
    );

    const items = {};
    for (const id of ids) {
      items[String(id)] = {
        related: {
          postCount: 0,
          avgLikes: null,
          avgComments: null,
          avgEng: null,
          engRate: null,
          avgViews: null,
          latestPostedAt: null,
        },
        recent: {
          postCount: 0,
          avgLikes: null,
          avgComments: null,
          avgEng: null,
          engRate: null,
          avgViews: null,
          latestPostedAt: null,
        },
        latest12: {
          postCount: 0,
          avgLikes: null,
          avgComments: null,
          avgEng: null,
          engRate: null,
          avgViews: null,
          latestPostedAt: null,
        },
      };
    }

    for (const r of creatorRows) {
      const key = String(r.id);
      if (!items[key]) {
        items[key] = { related: {}, recent: {}, latest12: {} };
      }

      items[key].related = {
        postCount: Number(r.related_post_count || 0),
        avgLikes:
          r.avg_likes_related != null ? Number(r.avg_likes_related) : null,
        avgComments:
          r.avg_comments_related != null
            ? Number(r.avg_comments_related)
            : null,
        avgEng: r.avg_eng_related != null ? Number(r.avg_eng_related) : null,
        engRate: r.eng_rate_related != null ? Number(r.eng_rate_related) : null,
        avgViews:
          r.avg_views_related != null ? Number(r.avg_views_related) : null,
        latestPostedAt: r.latest_related_posted_at || null,
      };

      items[key].recent = {
        postCount: Number(r.recent_post_count || 0),
        avgLikes:
          r.avg_likes_recent != null ? Number(r.avg_likes_recent) : null,
        avgComments:
          r.avg_comments_recent != null ? Number(r.avg_comments_recent) : null,
        avgEng: r.avg_eng_recent != null ? Number(r.avg_eng_recent) : null,
        engRate: r.eng_rate_recent != null ? Number(r.eng_rate_recent) : null,
        avgViews:
          r.avg_views_recent != null ? Number(r.avg_views_recent) : null,
        latestPostedAt: r.latest_recent_posted_at || null,
      };

      items[key].latest12 = {
        postCount: 0,
        avgLikes:
          r.avg_likes_latest12 != null ? Number(r.avg_likes_latest12) : null,
        avgComments:
          r.avg_comments_latest12 != null
            ? Number(r.avg_comments_latest12)
            : null,
        avgEng: r.avg_eng_latest12 != null ? Number(r.avg_eng_latest12) : null,
        engRate:
          r.eng_rate_latest12 != null ? Number(r.eng_rate_latest12) : null,
        avgViews:
          r.avg_views_latest12 != null ? Number(r.avg_views_latest12) : null,
        latestPostedAt: null,
      };
    }

    for (const row of latest12Counts) {
      const key = String(row.creator_id);
      if (!items[key]) {
        items[key] = { related: {}, recent: {}, latest12: {} };
      }
      const latest12 = items[key].latest12 || {};
      latest12.postCount = Number(row.post_count || 0);
      latest12.latestPostedAt = row.latest_posted_at || null;
      items[key].latest12 = latest12;
    }

    return Response.json({ success: true, data: { items } });
  } catch (error) {
    console.error("GET /api/creators/stats error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATORS_STATS_FAILED",
          message: error?.message || "統計値の取得に失敗しました",
        },
      },
      { status: 500 },
    );
  }
}
