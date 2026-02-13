import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { ensureListsSchema } from "../../route";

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

// GET /api/lists/:id/export
// 指定 List に属する Creator 一覧を CSV としてエクスポート（Owner only）
export async function GET(request, { params }) {
  try {
    await ensureListsSchema();

    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    const rawId = params?.id;
    const listId = Number(rawId);
    if (!rawId || Number.isNaN(listId)) {
      return Response.json(
        {
          success: false,
          error: { code: "INVALID_LIST_ID", message: "リストIDが不正です。" },
        },
        { status: 400 },
      );
    }

    // ✅ List の存在確認（workspaceスコープ）
    const listRows = await sql(
      `SELECT id, name
       FROM lists
       WHERE id = $1 AND workspace_id = $2`,
      [listId, workspaceId],
    );

    if (!listRows.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "LIST_NOT_FOUND",
            message: "指定されたリストが見つかりません。",
          },
        },
        { status: 404 },
      );
    }

    const list = listRows[0];

    const MAX_EXPORT_ROWS = 5000;

    const rows = await sql(
      `WITH list_counts AS (
         SELECT creator_id, COUNT(*) AS list_count
         FROM list_creators
         WHERE workspace_id = $2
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
         COALESCE(lc2.list_count, 0) AS "listCount",
         lc.status,
         lc.note,
         lc.created_at AS "membershipCreatedAt",
         lc.updated_at AS "membershipUpdatedAt"
       FROM list_creators lc
       JOIN creators c ON c.id = lc.creator_id
       LEFT JOIN list_counts lc2 ON lc2.creator_id = c.id
       WHERE lc.list_id = $1
         AND lc.workspace_id = $2
         AND c.workspace_id = $2
       ORDER BY c.followers_count DESC NULLS LAST, c.id DESC
       LIMIT ${MAX_EXPORT_ROWS}`,
      [listId, workspaceId],
    );

    // 先頭に List 内で使う列を寄せる
    const headers = [
      "list_id",
      "list_name",
      "creator_id",
      "platform",
      "username",
      "full_name",
      "status",
      "note",
      "followers_count",
      "list_count",
      "membership_created_at",
      "membership_updated_at",
      // 補助列
      "profile_image_url",
      "bio",
      "external_url",
      "follows_count",
      "ff_ratio",
      "related_post_count",
      "avg_likes_related",
      "avg_comments_related",
      "avg_eng_related",
      "eng_rate_related",
      "avg_views_related",
      "latest_related_posted_at",
    ];

    const lines = rows.map((r) =>
      [
        // 先頭グループ（List 文脈でよく使う列）
        escapeCsvValue(list.id),
        escapeCsvValue(list.name || ""),
        escapeCsvValue(r.id),
        escapeCsvValue(r.platform || ""),
        escapeCsvValue(r.username || ""),
        escapeCsvValue(r.fullName || ""),
        escapeCsvValue(r.status || ""),
        escapeCsvValue(r.note || ""),
        escapeCsvValue(r.followersCount ?? ""),
        escapeCsvValue(r.listCount ?? ""),
        escapeCsvValue(r.membershipCreatedAt || ""),
        escapeCsvValue(r.membershipUpdatedAt || ""),
        // 後半グループ（補助情報）
        escapeCsvValue(r.profileImageUrl || ""),
        escapeCsvValue(r.bio || ""),
        escapeCsvValue(r.externalUrl || ""),
        escapeCsvValue(r.followsCount ?? ""),
        escapeCsvValue(r.ffRatio ?? ""),
        escapeCsvValue(r.relatedPostCount ?? ""),
        escapeCsvValue(r.avgLikesRelated ?? ""),
        escapeCsvValue(r.avgCommentsRelated ?? ""),
        escapeCsvValue(r.avgEngRelated ?? ""),
        escapeCsvValue(r.engRateRelated ?? ""),
        escapeCsvValue(r.avgViewsRelated ?? ""),
        escapeCsvValue(r.latestRelatedPostedAt || ""),
      ].join(","),
    );

    const csvContent = [headers.join(","), ...lines].join("\n");
    const filename = `list_${list.id}_creators_${Date.now()}.csv`;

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
    console.error("GET /api/lists/:id/export error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "LIST_EXPORT_FAILED",
          message:
            error?.message ||
            "リスト内クリエイターのCSVエクスポートに失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
