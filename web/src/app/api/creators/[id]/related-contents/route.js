import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// GET /api/creators/:id/related-contents
// 指定 Creator に紐づく Content（投稿）を、Source ごとにグルーピングして返す
//
// ✅ 仕様（重要）
// - run_posts は課金/監査ログとして run 単位で複数行保持される（同一 post_id が複数 run に存在し得る）
// - ただし Creator 詳細の「関連投稿」は UX 指標として platform + post_id で重複排除する
// - 重複がある場合は「最新 run（search_runs.created_at が最大）の1行」を代表として返す
// - 任意: foundInRunCount (= COUNT(DISTINCT run_id)) を付与
export async function GET(request, { params }) {
  const ctx = await requireWorkspaceContext(request, {
    strict: true,
    requireEmailVerified: false,
  });
  if (!ctx.ok) return ctx.response;
  const workspaceId = ctx.workspaceId;

  const rawId = params?.id;
  const creatorId = Number(rawId);

  if (!rawId || Number.isNaN(creatorId) || creatorId <= 0) {
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_CREATOR_ID",
          message: "有効なクリエイターIDではありません。",
        },
      },
      { status: 400 },
    );
  }

  try {
    // Creator の存在チェック（エラーコードは既存どおり）
    const creators = await sql(
      `SELECT id, username, full_name
       FROM creators
       WHERE id = $1
         AND workspace_id = $2`,
      [creatorId, workspaceId],
    );

    if (!creators.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "CREATOR_NOT_FOUND",
            message: "指定されたクリエイターが見つかりません。",
          },
        },
        { status: 404 },
      );
    }
    const creatorRow = creators[0] || {};
    const creatorUsername = creatorRow?.username
      ? String(creatorRow.username)
      : "";
    const creatorFullName = creatorRow?.full_name
      ? String(creatorRow.full_name)
      : "";

    // ✅ Spec:
    // - run_posts は run 単位で複数行OK（課金/監査ログ）
    // - Creator詳細の関連投稿は (platform, post_id) で重複排除
    // - 重複時は「最新run(search_runs.created_at)」の1行を代表にする
    // - 任意: foundInRunCount (= COUNT(DISTINCT run_id))
    //
    // NOTE: 先に run_posts から最新代表行(latest_rp) を確定してから検索run(search_runs)をJOINする。
    //       （JOINで行が増殖→DISTINCTが効かない事故を避けるため）
    const rows = await sql(
      `WITH latest_rp AS (
         SELECT DISTINCT ON (rp.creator_id, rp.platform, rp.post_id)
           rp.id              AS content_id,
           rp.run_id          AS source_id,
           rp.platform        AS platform,
           rp.post_id         AS post_id,
           rp.post_url        AS post_url,
           rp.thumbnail_url   AS thumbnail_url,
           rp.post_caption    AS post_caption,
           rp.owner_username  AS owner_username,
           rp.profile_image_url AS profile_image_url,
           rp.post_date       AS post_date,
           rp.likes_count     AS likes_count,
           rp.comments_count  AS comments_count,
           rp.play_count      AS play_count,
           rp.engagement_rate AS engagement_rate,
           rp.media_status    AS media_status,
           sr.created_at      AS executed_at,
           sr.search_type     AS search_type,
           sr.search_query    AS search_query
         FROM run_posts rp
         INNER JOIN search_runs sr ON sr.id = rp.run_id
         WHERE rp.creator_id = $1
           AND sr.workspace_id = $2
           AND rp.deleted_at IS NULL
           AND rp.platform IS NOT NULL
           AND rp.post_id IS NOT NULL
           AND rp.post_id <> ''
           AND sr.search_type <> 'manual_register'
         ORDER BY rp.creator_id, rp.platform, rp.post_id,
                  sr.created_at DESC NULLS LAST,
                  rp.created_at DESC NULLS LAST,
                  rp.id DESC
       ),
       counts AS (
         SELECT
           rp.platform,
           rp.post_id,
           COUNT(DISTINCT rp.run_id)::bigint AS found_in_run_count
         FROM run_posts rp
         INNER JOIN search_runs sr2 ON sr2.id = rp.run_id
         WHERE rp.creator_id = $1
           AND sr2.workspace_id = $2
           AND rp.deleted_at IS NULL
           AND rp.platform IS NOT NULL
           AND rp.post_id IS NOT NULL
           AND rp.post_id <> ''
           AND sr2.search_type <> 'manual_register'
         GROUP BY rp.platform, rp.post_id
       )
       SELECT
         l.source_id,
         l.search_type,
         l.search_query,
         l.executed_at,
         l.content_id,
         l.platform,
         l.post_id,
         l.post_url,
         l.thumbnail_url,
         l.post_caption,
         l.owner_username,
         l.profile_image_url,
         l.post_date,
         l.likes_count,
         l.comments_count,
         l.play_count,
         l.engagement_rate,
         l.media_status,
         c.found_in_run_count
       FROM latest_rp l
       INNER JOIN counts c
         ON c.platform = l.platform AND c.post_id = l.post_id
       ORDER BY l.executed_at DESC NULLS LAST, l.post_date DESC NULLS LAST, l.content_id DESC`,
      [creatorId, workspaceId],
    );

    // Source(run) ごとにグルーピング（ただし各 post は「最新run の source」にのみ属する）
    const groupsMap = new Map();

    for (const row of rows) {
      const sourceId = row.source_id;
      if (!groupsMap.has(sourceId)) {
        const sourceNameParts = [];
        if (row.search_type) sourceNameParts.push(String(row.search_type));
        if (row.search_query) sourceNameParts.push(String(row.search_query));
        const sourceName = sourceNameParts.join(" / ") || `Source #${sourceId}`;

        groupsMap.set(sourceId, {
          sourceId,
          sourceName,
          executedAt: row.executed_at,
          contentCount: 0,
          items: [],
        });
      }

      const group = groupsMap.get(sourceId);
      group.items.push({
        // ✅ include id for PostModal navigation
        id: row.content_id,
        contentId: row.content_id,
        platform: row.platform,
        postId: row.post_id,
        postUrl: row.post_url,
        thumbnailUrl: row.thumbnail_url,
        displayUrl: row.thumbnail_url,
        postCaption: row.post_caption || "",
        ownerUsername:
          row.owner_username || creatorUsername || creatorFullName || "",
        creatorFullName: creatorFullName || null,
        profileImageUrl: row.profile_image_url || null,
        postDate: row.post_date,
        likesCount: Number(row.likes_count || 0),
        commentsCount: Number(row.comments_count || 0),
        viewsCount: Number(row.play_count || 0),
        engRate:
          typeof row.engagement_rate === "number" ||
          typeof row.engagement_rate === "bigint"
            ? Number(row.engagement_rate)
            : row.engagement_rate !== null && row.engagement_rate !== undefined
              ? Number(row.engagement_rate)
              : null,
        mediaStatus: row.media_status || "kept",
        foundInRunCount: Number(row.found_in_run_count || 0),
      });
      group.contentCount = group.items.length;
    }

    const groups = Array.from(groupsMap.values());

    return Response.json({
      success: true,
      data: {
        groups,
      },
    });
  } catch (error) {
    console.error("GET /api/creators/:id/related-contents error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_RELATED_CONTENTS_FAILED",
          message:
            error?.message ||
            "クリエイターに紐づく関連投稿の取得に失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
