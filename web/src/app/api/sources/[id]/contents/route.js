import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// GET /api/sources/:id/contents
// content_sources 経由で run_posts を参照するログ閲覧用 API
// query:
// - page, pageSize(max 100)
// - include_deleted (default false)
// - sort: post_date_desc / likes_desc / comments_desc / views_desc （+ id DESC）
// - creatorId (optional): filter by rp.creator_id
export async function GET(request, { params: { id } }) {
  try {
    const runId = Number(id);
    if (!runId || Number.isNaN(runId)) {
      return Response.json(
        {
          success: false,
          error: { code: "INVALID_ID", message: "無効な ID です" },
        },
        { status: 400 },
      );
    }

    // ✅ Multi-tenant safety: always scope by workspace
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    // ✅ Do not leak existence across workspaces
    const sourceRows = await sql(
      `SELECT id
       FROM sources
       WHERE id = $1 AND workspace_id = $2
       LIMIT 1`,
      [runId, workspaceId],
    );

    if (!sourceRows.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "SOURCE_NOT_FOUND",
            message: "指定の Source が見つかりません。",
          },
        },
        { status: 404 },
      );
    }

    const { searchParams } = new URL(request.url);
    const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
    const pageSizeRaw = parseInt(searchParams.get("pageSize") || "50", 10);
    const pageSize = Math.min(Math.max(pageSizeRaw || 50, 1), 100);
    const includeDeleted = searchParams.get("include_deleted") === "true";
    const sort = (searchParams.get("sort") || "post_date_desc").trim();

    const creatorIdRaw = searchParams.get("creatorId");
    const creatorId = creatorIdRaw ? Number(creatorIdRaw) : null;

    const whereClauses = [
      "cs.source_id = $1",
      "cs.workspace_id = $2",
      "rp.workspace_id = $2",
    ];
    const values = [runId, workspaceId];
    let p = 3;

    if (!includeDeleted) {
      whereClauses.push(
        "(rp.deleted_at IS NULL AND (rp.media_status IS NULL OR rp.media_status = 'kept'))",
      );
    }

    if (creatorId && Number.isFinite(creatorId) && creatorId > 0) {
      whereClauses.push(`rp.creator_id = $${p}`);
      values.push(Math.trunc(creatorId));
      p += 1;
    }

    const whereSql = whereClauses.length
      ? `WHERE ${whereClauses.join(" AND ")}`
      : "";

    let orderBy;
    switch (sort) {
      case "likes_desc":
        orderBy = "rp.likes_count DESC NULLS LAST, rp.id DESC";
        break;
      case "comments_desc":
        orderBy = "rp.comments_count DESC NULLS LAST, rp.id DESC";
        break;
      case "views_desc":
        orderBy = "rp.play_count DESC NULLS LAST, rp.id DESC";
        break;
      case "post_date_desc":
      default:
        orderBy = "rp.post_date DESC NULLS LAST, rp.id DESC";
        break;
    }

    const offset = (page - 1) * pageSize;

    const countQuery = `SELECT COUNT(*)::bigint AS count
      FROM content_sources cs
      JOIN run_posts rp ON rp.id = cs.content_id
      ${whereSql}`;

    const listQuery = `SELECT
        rp.id,
        rp.platform,
        rp.post_id,
        rp.owner_username,
        rp.owner_full_name,
        rp.post_caption,
        rp.post_date,
        rp.likes_count,
        rp.comments_count,
        rp.play_count,
        rp.collect_count,
        rp.music_name,
        rp.post_url,
        rp.thumbnail_url,
        rp.profile_image_url,
        rp.is_sponsored,
        rp.location_name,
        rp.deleted_at,
        rp.media_status,
        rp.media_deleted_at
      FROM content_sources cs
      JOIN run_posts rp ON rp.id = cs.content_id
      ${whereSql}
      ORDER BY ${orderBy}
      LIMIT $${p} OFFSET $${p + 1}`;

    const [countRows, rows] = await sql.transaction((txn) => [
      txn(countQuery, values),
      txn(listQuery, [...values, pageSize, offset]),
    ]);

    const total = Number(countRows?.[0]?.count || 0);

    const items = rows.map((r) => ({
      id: r.id,
      platform: r.platform,
      postId: r.post_id,
      ownerUsername: r.owner_username,
      ownerFullName: r.owner_full_name,
      postCaption: r.post_caption,
      postDate: r.post_date,
      likesCount: Number(r.likes_count || 0),
      commentsCount: Number(r.comments_count || 0),
      playCount: Number(r.play_count || 0),
      collectCount: Number(r.collect_count || 0),
      musicName: r.music_name || "",
      postUrl: r.post_url || null,
      thumbnailUrl: r.thumbnail_url || null,
      profileImageUrl: r.profile_image_url || null,
      isSponsored: !!r.is_sponsored,
      locationName: r.location_name || "",
      deletedAt: r.deleted_at || null,
      mediaStatus: r.media_status || null,
      mediaDeletedAt: r.media_deleted_at || null,
    }));

    return Response.json({
      success: true,
      data: {
        items,
        total,
        page,
        pageSize,
      },
    });
  } catch (error) {
    console.error("GET /api/sources/:id/contents error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "SOURCE_CONTENTS_FAILED",
          message: error?.message || "Source コンテンツの取得に失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
