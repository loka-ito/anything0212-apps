import sql from "@/app/api/utils/sql";
import { resolvePublicListCreatorContext } from "../_shared";

// GET /api/share/lists/:publicToken/creators/:creatorId/latest12
// 認証不要（公開リンク向け）。対象クリエイターが当該リストに含まれる場合のみ取得可能。
export async function GET(_request, { params }) {
  try {
    const ctx = await resolvePublicListCreatorContext(params);
    if (!ctx.ok) return ctx.response;

    const { creatorId, workspaceId } = ctx;

    const creators = await sql(
      `SELECT id, platform, username, full_name, profile_image_url
       FROM creators
       WHERE id = $1
         AND ($2::bigint IS NULL OR workspace_id = $2)`,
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
    const platform = String(creatorRow?.platform || "").toLowerCase();
    if (platform !== "instagram") {
      return Response.json(
        {
          success: false,
          error: {
            code: "PLATFORM_NOT_SUPPORTED",
            message: "Latest12はInstagramのみ対応しています。",
          },
        },
        { status: 400 },
      );
    }

    const rows = await sql(
      `SELECT
         id,
         platform,
         platform_post_id,
         owner_username,
         post_caption,
         post_date,
         likes_count,
         comments_count,
         play_count,
         collect_count,
         thumbnail_url,
         post_url
       FROM latest12_posts
       WHERE creator_id = $1
         AND ($2::bigint IS NULL OR workspace_id = $2)
       ORDER BY post_date DESC NULLS LAST, id DESC`,
      [creatorId, workspaceId],
    );

    const ownerUsername = creatorRow?.username
      ? String(creatorRow.username)
      : "";
    const creatorFullName = creatorRow?.full_name
      ? String(creatorRow.full_name)
      : "";
    const profileImageUrl = creatorRow?.profile_image_url
      ? String(creatorRow.profile_image_url)
      : null;

    const items = rows.map((r) => {
      const likes = Number(r.likes_count || 0) || 0;
      const comments = Number(r.comments_count || 0) || 0;
      const collects = Number(r.collect_count || 0) || 0;
      const engCount = likes + comments + collects;
      return {
        id: r.id,
        platform: r.platform,
        platformPostId: r.platform_post_id,
        postDate: r.post_date,
        likesCount: likes,
        commentsCount: comments,
        viewsCount: Number(r.play_count || 0) || 0,
        savesCount: collects,
        engCount,
        thumbnailUrl: r.thumbnail_url,
        displayUrl: r.thumbnail_url,
        postUrl: r.post_url,
        ownerUsername:
          r.owner_username || ownerUsername || creatorFullName || "",
        creatorFullName: creatorFullName || null,
        profileImageUrl,
        postCaption: r.post_caption || "",
        mediaStatus: "kept",
      };
    });

    return Response.json({
      success: true,
      data: { items },
    });
  } catch (error) {
    console.error("GET /api/share/lists/:token/creators/:id/latest12 error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "PUBLIC_CREATOR_LATEST12_FAILED",
          message:
            error?.message ||
            "クリエイターの直近投稿（Latest12）の取得に失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
