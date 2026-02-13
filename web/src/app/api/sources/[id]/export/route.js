import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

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

export async function GET(request, { params: { id } }) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const sourceId = Number(id);
    if (!sourceId || Number.isNaN(sourceId)) {
      return Response.json(
        {
          success: false,
          error: { code: "INVALID_ID", message: "無効な ID です" },
        },
        { status: 400 },
      );
    }

    const { searchParams } = new URL(request.url);
    const includeDeleted = searchParams.get("include_deleted") === "true";
    const sort = (searchParams.get("sort") || "post_date_desc").trim();

    const whereClauses = [
      "cs.source_id = $1",
      "cs.workspace_id = $2",
      "rp.workspace_id = $2",
    ];
    const values = [sourceId, workspaceId];
    let p = 3;

    if (!includeDeleted) {
      whereClauses.push(
        "(rp.deleted_at IS NULL AND (rp.media_status IS NULL OR rp.media_status = 'kept'))",
      );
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

    const MAX_EXPORT_ROWS = 10000;

    const query = `SELECT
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
      LIMIT $${p}`;

    const rows = await sql(query, [...values, MAX_EXPORT_ROWS]);

    // 先頭に投稿の識別と主要指標を寄せる
    const headers = [
      "id",
      "platform",
      "post_id",
      "post_url",
      "post_date",
      "owner_username",
      "likes_count",
      "comments_count",
      "play_count",
      "collect_count",
      "thumbnail_url",
      "deleted_at",
      "media_status",
      "media_deleted_at",
      "post_caption",
      // 補助列
      "owner_full_name",
      "music_name",
      "location_name",
      "is_sponsored",
      "profile_image_url",
    ];

    const lines = rows.map((r) =>
      [
        // 先頭グループ
        escapeCsvValue(r.id),
        escapeCsvValue(r.platform || ""),
        escapeCsvValue(r.post_id || ""),
        escapeCsvValue(r.post_url || ""),
        escapeCsvValue(r.post_date || ""),
        escapeCsvValue(r.owner_username || ""),
        escapeCsvValue(r.likes_count ?? ""),
        escapeCsvValue(r.comments_count ?? ""),
        escapeCsvValue(r.play_count ?? ""),
        escapeCsvValue(r.collect_count ?? ""),
        escapeCsvValue(r.thumbnail_url || ""),
        escapeCsvValue(r.deleted_at || ""),
        escapeCsvValue(r.media_status || ""),
        escapeCsvValue(r.media_deleted_at || ""),
        escapeCsvValue(r.post_caption || ""),
        // 後半グループ
        escapeCsvValue(r.owner_full_name || ""),
        escapeCsvValue(r.music_name || ""),
        escapeCsvValue(r.location_name || ""),
        escapeCsvValue(r.is_sponsored ? "はい" : "いいえ"),
        escapeCsvValue(r.profile_image_url || ""),
      ].join(","),
    );

    const csvContent = [headers.join(","), ...lines].join("\n");
    const filename = `source_${id}_contents_${Date.now()}.csv`;

    const returnedCount = rows.length;
    const truncated = returnedCount >= MAX_EXPORT_ROWS ? "1" : "0";

    return new Response("\uFEFF" + csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Export-Limit": String(MAX_EXPORT_ROWS),
        "X-Export-Returned": String(returnedCount),
        "X-Export-Truncated": truncated,
      },
    });
  } catch (error) {
    console.error("GET /api/sources/:id/export error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "SOURCE_EXPORT_FAILED",
          message:
            error?.message ||
            "Source コンテンツのCSVエクスポートに失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
