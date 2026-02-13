import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { ensureListsSchema } from "../route";

export async function GET(request, { params }) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    await ensureListsSchema();

    const rawId = params?.id;
    const listId = Number(rawId);
    if (!rawId || Number.isNaN(listId)) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_LIST_ID",
            message: "リストIDが不正です。",
          },
        },
        { status: 400 },
      );
    }

    // 🔽 CHANGED: クエリパラメータで creators を含めるか判定
    const { searchParams } = new URL(request.url);
    const includeCreators = searchParams.get("includeCreators") === "1";

    const listRows = await sql(
      `SELECT id, name, description, created_at, updated_at, public_token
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

    const statsRows = await sql(
      `SELECT
         COUNT(*)::bigint AS total,
         COUNT(*) FILTER (WHERE status = 'ok')::bigint AS ok_count,
         COUNT(*) FILTER (WHERE status = 'ng')::bigint AS ng_count,
         COUNT(*) FILTER (WHERE status = 'hold')::bigint AS hold_count,
         COUNT(*) FILTER (WHERE status = 'unreviewed')::bigint AS unreviewed_count
       FROM list_creators
       WHERE list_id = $1 AND workspace_id = $2`,
      [listId, workspaceId],
    );

    const statsRow = statsRows[0] || {};

    let creators = undefined;

    // 🔽 CHANGED: creators は必要なときだけ取得
    if (includeCreators) {
      const creatorRows = await sql(
        `SELECT
           c.id,
           c.platform,
           c.username,
           c.full_name,
           c.profile_image_url,
           c.followers_count,
           c.ff_ratio,
           lc.status,
           lc.note,
           lc.updated_at,
           (
             SELECT COUNT(*)
             FROM list_creators lc2
             WHERE lc2.creator_id = c.id AND lc2.workspace_id = $2
           ) AS list_count
         FROM list_creators lc
         JOIN creators c ON c.id = lc.creator_id AND c.workspace_id = $2
         WHERE lc.list_id = $1 AND lc.workspace_id = $2
         ORDER BY c.followers_count DESC NULLS LAST, c.id DESC`,
        [listId, workspaceId],
      );

      creators = creatorRows.map((r) => ({
        id: r.id,
        platform: r.platform,
        username: r.username,
        fullName: r.full_name,
        profileImageUrl: r.profile_image_url,
        followersCount: r.followers_count,
        ffRatio: r.ff_ratio,
        judgementStatus: r.status,
        judgementNote: r.note,
        status: r.status,
        note: r.note,
        membershipUpdatedAt: r.updated_at,
        listCount: Number(r.list_count || 0),
      }));
    }

    return Response.json({
      success: true,
      data: {
        list: {
          id: list.id,
          name: list.name,
          description: list.description,
          createdAt: list.created_at,
          updatedAt: list.updated_at,
          publicToken: list.public_token || null,
        },
        stats: {
          totalCreators: Number(statsRow.total || 0),
          okCount: Number(statsRow.ok_count || 0),
          ngCount: Number(statsRow.ng_count || 0),
          holdCount: Number(statsRow.hold_count || 0),
          unreviewedCount: Number(statsRow.unreviewed_count || 0),
        },
        // 🔽 CHANGED: includeCreators=1 のときだけ含まれる
        ...(includeCreators ? { creators } : {}),
      },
    });
  } catch (error) {
    console.error("List detail GET error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "LIST_DETAIL_FAILED",
          message:
            error?.message ||
            "リスト詳細の取得に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
