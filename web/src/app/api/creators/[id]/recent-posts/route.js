import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

function toIntInRange(v, { min, max, fallback }) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

// GET /api/creators/:id/recent-posts?limit=12
// IG以外の「Recent posts」用。
// ✅ DB read only: run_posts を読むだけ（新規RUNを回さない）
export async function GET(request, { params }) {
  const ctx = await requireWorkspaceContext(request, {
    strict: true,
    requireEmailVerified: false,
  });
  if (!ctx.ok) return ctx.response;
  const workspaceId = ctx.workspaceId;

  try {
    const idRaw = params?.id;
    const creatorId = Number(idRaw);

    if (!idRaw || Number.isNaN(creatorId) || creatorId <= 0) {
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

    const { searchParams } = new URL(request.url);
    const limit = toIntInRange(searchParams.get("limit"), {
      min: 1,
      max: 50,
      fallback: 12,
    });

    // Creator exists + platform check
    const creators = await sql(
      `SELECT id, platform, username, full_name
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
    const platform = String(creatorRow?.platform || "").toLowerCase();
    const creatorUsername = creatorRow?.username
      ? String(creatorRow.username)
      : "";
    const creatorFullName = creatorRow?.full_name
      ? String(creatorRow.full_name)
      : "";
    if (platform === "instagram") {
      return Response.json(
        {
          success: false,
          error: {
            code: "PLATFORM_NOT_SUPPORTED",
            message:
              "InstagramはLatest12を利用してください（/api/creators/:id/latest12）。",
          },
        },
        { status: 400 },
      );
    }

    // ✅ Recent は manual_register の最新runのみを対象にする。
    // related(source) 投稿を直近投稿に混ぜないため、fallback は行わない。
    // NOTE: search_runs.creator_id が NULL になりうるため run_creators 経由で run を特定する。
    const latestRunRows = await sql(
      `SELECT DISTINCT ON (rc.creator_id)
         sr.id AS run_id
       FROM run_creators rc
       INNER JOIN search_runs sr
         ON sr.id = rc.run_id
        AND sr.workspace_id = rc.workspace_id
       WHERE rc.creator_id = $1
         AND rc.workspace_id = $2
         AND sr.workspace_id = $2
         AND sr.search_type = 'manual_register'
         AND sr.status IN ('saved','saved_with_warnings','succeeded')
       ORDER BY rc.creator_id, sr.created_at DESC, sr.id DESC`,
      [creatorId, workspaceId],
    );

    const latestRunId = latestRunRows?.[0]?.run_id
      ? Number(latestRunRows[0].run_id)
      : null;

    // run_posts が0件なら空配列
    if (!latestRunId || !Number.isFinite(latestRunId) || latestRunId <= 0) {
      return Response.json({
        success: true,
        data: {
          items: [],
        },
      });
    }

    const rows = await sql(
      `SELECT
         rp.id,
         rp.platform,
         rp.post_id,
         rp.owner_username,
         rp.post_caption,
         rp.post_date,
         rp.likes_count,
         rp.comments_count,
         rp.play_count,
         rp.collect_count,
         rp.thumbnail_url,
         rp.post_url,
         rp.profile_image_url,
         rp.media_status
       FROM run_posts rp
       INNER JOIN search_runs sr ON sr.id = rp.run_id
       WHERE rp.creator_id = $1
         AND rp.run_id = $2
         AND sr.workspace_id = $3
         AND rp.deleted_at IS NULL
         AND rp.platform IS NOT NULL
         AND rp.post_id IS NOT NULL
         AND rp.post_id <> ''
       ORDER BY rp.post_date DESC NULLS LAST, rp.created_at DESC NULLS LAST, rp.id DESC
       LIMIT $4`,
      [creatorId, latestRunId, workspaceId, limit],
    );

    const items = rows.map((r) => {
      // ✅ 必須仕様A-1/A-3: 未取得は NULL のまま返す（0にしない）
      const likes = r.likes_count === null ? null : Number(r.likes_count);
      const comments =
        r.comments_count === null ? null : Number(r.comments_count);
      const collects =
        r.collect_count === null ? null : Number(r.collect_count);
      const views = r.play_count === null ? null : Number(r.play_count);

      const likesNum = Number.isFinite(likes) ? likes : null;
      const commentsNum = Number.isFinite(comments) ? comments : null;
      const collectsNum = Number.isFinite(collects) ? collects : null;

      const engCount =
        likesNum === null && commentsNum === null && collectsNum === null
          ? null
          : (likesNum || 0) + (commentsNum || 0) + (collectsNum || 0);

      return {
        id: r.id,
        platform: r.platform,
        platformPostId: r.post_id,
        postDate: r.post_date,
        likesCount: likesNum,
        commentsCount: commentsNum,
        viewsCount: Number.isFinite(views) ? views : null,
        savesCount: collectsNum,
        engCount,
        thumbnailUrl: r.thumbnail_url,
        displayUrl: r.thumbnail_url,
        postUrl: r.post_url,
        mediaStatus: r.media_status || "kept",
        // ✅ For PostModal normalization
        ownerUsername:
          r.owner_username || creatorUsername || creatorFullName || "",
        creatorFullName: creatorFullName || null,
        profileImageUrl: r.profile_image_url || null,
        postCaption: r.post_caption || "",
      };
    });

    return Response.json({
      success: true,
      data: {
        items,
      },
    });
  } catch (error) {
    console.error("GET /api/creators/[id]/recent-posts error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_RECENT_POSTS_FAILED",
          message:
            error?.message ||
            "クリエイターの直近投稿（Recent）の取得に失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
