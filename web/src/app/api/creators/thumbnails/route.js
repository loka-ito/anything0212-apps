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

// GET /api/creators/thumbnails?ids=1,2,3
// Creators list (Phase 2-1): return small thumbnail lists for related posts + latest12 posts.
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

    // Related posts (run_posts)
    // ✅ 必須仕様B-2: related は manual_register を必ず除外する
    const relatedRows = await sql(
      `WITH latest_rp AS (
         SELECT DISTINCT ON (rp.creator_id, rp.platform, rp.post_id)
           rp.creator_id,
           rp.platform,
           rp.post_id,
           rp.thumbnail_url,
           rp.post_url,
           rp.post_date,
           sr.created_at AS executed_at,
           rp.created_at AS row_created_at,
           rp.id AS content_id
         FROM run_posts rp
         INNER JOIN search_runs sr ON sr.id = rp.run_id
         INNER JOIN creators c ON c.id = rp.creator_id
         WHERE rp.creator_id = ANY($1)
           AND c.workspace_id = $2
           AND sr.workspace_id = $2
           AND rp.deleted_at IS NULL
           AND rp.media_status = 'kept'
           AND rp.thumbnail_url IS NOT NULL
           AND rp.platform IS NOT NULL
           AND rp.post_id IS NOT NULL
           AND rp.post_id <> ''
           AND sr.search_type <> 'manual_register'
         ORDER BY rp.creator_id, rp.platform, rp.post_id,
                  sr.created_at DESC NULLS LAST,
                  rp.created_at DESC NULLS LAST,
                  rp.id DESC
       ),
       ranked AS (
         SELECT
           creator_id,
           thumbnail_url,
           post_url,
           ROW_NUMBER() OVER (
             PARTITION BY creator_id
             ORDER BY post_date DESC NULLS LAST,
                      executed_at DESC NULLS LAST,
                      row_created_at DESC NULLS LAST,
                      content_id DESC
           ) AS rn
         FROM latest_rp
       )
       SELECT creator_id, thumbnail_url, post_url
       FROM ranked
       WHERE rn <= 12
       ORDER BY creator_id, rn ASC`,
      [ids, workspaceId],
    );

    // Recent posts (manual_register 最新runのみ) -> thumbs max 5
    // ✅ 追加要件: ORDER BY は post_date だけに依存しない（安定ソート必須）
    // NOTE: manual_register は search_runs.creator_id が NULL になるケースがあるため、run_creators.creator_id を参照する。
    const recentRows = await sql(
      `WITH latest_manual AS (
         SELECT DISTINCT ON (rc.creator_id)
           rc.creator_id,
           sr.id AS run_id
         FROM run_creators rc
         INNER JOIN search_runs sr
           ON sr.id = rc.run_id
          AND sr.workspace_id = rc.workspace_id
         WHERE rc.creator_id = ANY($1)
           AND rc.creator_id IS NOT NULL
           AND rc.workspace_id = $2
           AND sr.workspace_id = $2
           AND sr.search_type = 'manual_register'
           AND sr.status IN ('saved','saved_with_warnings','succeeded')
         ORDER BY rc.creator_id, sr.created_at DESC, sr.id DESC
       ),
       ranked AS (
         SELECT
           lm.creator_id,
           rp.thumbnail_url,
           rp.post_url,
           ROW_NUMBER() OVER (
             PARTITION BY lm.creator_id
             ORDER BY rp.post_date DESC NULLS LAST,
                      rp.id DESC
           ) AS rn
         FROM latest_manual lm
         INNER JOIN run_posts rp
           ON rp.run_id = lm.run_id
          AND rp.creator_id = lm.creator_id
         WHERE rp.deleted_at IS NULL
           AND rp.media_status = 'kept'
           AND rp.thumbnail_url IS NOT NULL
           AND rp.platform IS NOT NULL
           AND rp.post_id IS NOT NULL
           AND rp.post_id <> ''
       )
       SELECT creator_id, thumbnail_url, post_url
       FROM ranked
       WHERE rn <= 5
       ORDER BY creator_id, rn ASC`,
      [ids, workspaceId],
    );

    // Latest12 posts (latest12_posts)
    const latest12Rows = await sql(
      `WITH ranked AS (
         SELECT
           lp.creator_id,
           lp.thumbnail_url,
           lp.post_url,
           ROW_NUMBER() OVER (
             PARTITION BY lp.creator_id
             ORDER BY lp.post_date DESC NULLS LAST, lp.id DESC
           ) AS rn
         FROM latest12_posts lp
         INNER JOIN creators c ON c.id = lp.creator_id
         WHERE lp.creator_id = ANY($1)
           AND c.workspace_id = $2
           AND lp.thumbnail_url IS NOT NULL
       )
       SELECT creator_id, thumbnail_url, post_url
       FROM ranked
       WHERE rn <= 12
       ORDER BY creator_id, rn ASC`,
      [ids, workspaceId],
    );

    const items = {};
    for (const id of ids) {
      items[String(id)] = { related: [], recent: [], latest12: [] };
    }

    for (const r of relatedRows) {
      const key = String(r.creator_id);
      if (!items[key]) {
        items[key] = { related: [], recent: [], latest12: [] };
      }
      items[key].related.push({
        thumbnailUrl: r.thumbnail_url,
        postUrl: r.post_url,
      });
    }

    for (const r of recentRows) {
      const key = String(r.creator_id);
      if (!items[key]) {
        items[key] = { related: [], recent: [], latest12: [] };
      }
      items[key].recent.push({
        thumbnailUrl: r.thumbnail_url,
        postUrl: r.post_url,
      });
    }

    for (const r of latest12Rows) {
      const key = String(r.creator_id);
      if (!items[key]) {
        items[key] = { related: [], recent: [], latest12: [] };
      }
      items[key].latest12.push({
        thumbnailUrl: r.thumbnail_url,
        postUrl: r.post_url,
      });
    }

    return Response.json({ success: true, data: { items } });
  } catch (error) {
    console.error("GET /api/creators/thumbnails error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_THUMBNAILS_FAILED",
          message: error?.message || "サムネイルの取得に失敗しました",
        },
      },
      { status: 500 },
    );
  }
}
