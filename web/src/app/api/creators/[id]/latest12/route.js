import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

// GET /api/creators/:id/latest12
// Creator の latest12_posts スナップショットを返す（instagram 専用）
export async function GET(request, { params }) {
  const ctx = await requireWorkspaceContext(request, {
    strict: true,
    requireEmailVerified: false,
  });
  if (!ctx.ok) return ctx.response;
  const workspaceId = ctx.workspaceId;

  try {
    const idRaw = params?.id;
    const idNum = Number(idRaw);
    if (!idRaw || Number.isNaN(idNum) || idNum <= 0) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_CREATOR_ID",
            message: "有効なクリエイターIDを指定してください。",
          },
        },
        { status: 400 },
      );
    }

    // Creator の存在 + platform確認
    const creators = await sql(
      `SELECT id, platform, has_latest12, username, full_name, profile_image_url
       FROM creators
       WHERE id = $1
         AND workspace_id = $2`,
      [idNum, workspaceId],
    );

    if (creators.length === 0) {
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
       ORDER BY post_date DESC NULLS LAST, id DESC`,
      [idNum],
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
        // ✅ For PostModal normalization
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
      data: {
        items,
      },
    });
  } catch (error) {
    console.error("GET /api/creators/[id]/latest12 error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_LATEST12_FAILED",
          message:
            error?.message ||
            "クリエイターの直近投稿（Latest12）の取得に失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
