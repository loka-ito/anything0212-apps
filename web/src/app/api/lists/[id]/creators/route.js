import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { ensureListsSchema } from "../../route";

// GET /api/lists/:id/creators
// query: page, pageSize, search, status, sort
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
          error: { code: "INVALID_LIST_ID", message: "リストIDが不正です。" },
        },
        { status: 400 },
      );
    }

    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page") || "1"));
    const pageSizeRaw = Number(url.searchParams.get("pageSize") || "50");
    const pageSize = Math.min(Math.max(1, pageSizeRaw || 50), 200);
    const status = (url.searchParams.get("status") || "all").trim();
    const search = (url.searchParams.get("search") || "").trim();
    const sort = (url.searchParams.get("sort") || "followers_desc").trim();

    const allowedStatuses = new Set(["all", "unreviewed", "ok", "ng", "hold"]);
    if (!allowedStatuses.has(status)) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_STATUS",
            message:
              "status は all / unreviewed / ok / ng / hold のいずれかを指定してください。",
          },
        },
        { status: 400 },
      );
    }

    let orderBy;
    switch (sort) {
      case "followers_asc":
        orderBy = "c.followers_count ASC NULLS LAST, c.id DESC";
        break;

      // ✅ NEW: following (follows_count) sort
      case "following_desc":
        orderBy = "c.follows_count DESC NULLS LAST, c.id DESC";
        break;
      case "following_asc":
        orderBy = "c.follows_count ASC NULLS LAST, c.id DESC";
        break;

      // ✅ unified "latest" sort (IG: latest12, others: recent)
      case "latest_avg_likes_desc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_likes_latest12 ELSE c.avg_likes_recent END) DESC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_likes_asc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_likes_latest12 ELSE c.avg_likes_recent END) ASC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_comments_desc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_comments_latest12 ELSE c.avg_comments_recent END) DESC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_comments_asc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_comments_latest12 ELSE c.avg_comments_recent END) ASC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_eng_desc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_eng_latest12 ELSE c.avg_eng_recent END) DESC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_eng_asc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_eng_latest12 ELSE c.avg_eng_recent END) ASC NULLS LAST, c.id DESC";
        break;
      case "latest_eng_rate_desc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.eng_rate_latest12 ELSE c.eng_rate_recent END) DESC NULLS LAST, c.id DESC";
        break;
      case "latest_eng_rate_asc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.eng_rate_latest12 ELSE c.eng_rate_recent END) ASC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_views_desc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_views_latest12 ELSE c.avg_views_recent END) DESC NULLS LAST, c.id DESC";
        break;
      case "latest_avg_views_asc":
        orderBy =
          "(CASE WHEN c.platform = 'instagram' THEN c.avg_views_latest12 ELSE c.avg_views_recent END) ASC NULLS LAST, c.id DESC";
        break;

      // ✅ related metrics
      case "related_post_count_desc":
        orderBy = "c.related_post_count DESC NULLS LAST, c.id DESC";
        break;
      case "related_post_count_asc":
        orderBy = "c.related_post_count ASC NULLS LAST, c.id DESC";
        break;
      case "related_avg_likes_desc":
        orderBy = "c.avg_likes_related DESC NULLS LAST, c.id DESC";
        break;
      case "related_avg_likes_asc":
        orderBy = "c.avg_likes_related ASC NULLS LAST, c.id DESC";
        break;
      case "related_avg_comments_desc":
        orderBy = "c.avg_comments_related DESC NULLS LAST, c.id DESC";
        break;
      case "related_avg_comments_asc":
        orderBy = "c.avg_comments_related ASC NULLS LAST, c.id DESC";
        break;
      case "related_avg_eng_desc":
        orderBy = "c.avg_eng_related DESC NULLS LAST, c.id DESC";
        break;
      case "related_avg_eng_asc":
        orderBy = "c.avg_eng_related ASC NULLS LAST, c.id DESC";
        break;
      case "related_eng_rate_desc":
        orderBy = "c.eng_rate_related DESC NULLS LAST, c.id DESC";
        break;
      case "related_eng_rate_asc":
        orderBy = "c.eng_rate_related ASC NULLS LAST, c.id DESC";
        break;
      case "related_avg_views_desc":
        orderBy = "c.avg_views_related DESC NULLS LAST, c.id DESC";
        break;
      case "related_avg_views_asc":
        orderBy = "c.avg_views_related ASC NULLS LAST, c.id DESC";
        break;

      // ✅ ff ratio
      case "ff_ratio_desc":
        orderBy = "c.ff_ratio DESC NULLS LAST, c.id DESC";
        break;
      case "ff_ratio_asc":
        orderBy = "c.ff_ratio ASC NULLS LAST, c.id DESC";
        break;

      // keep existing
      case "username_asc":
        orderBy = "LOWER(c.username) ASC, c.id DESC";
        break;
      case "username_desc":
        orderBy = "LOWER(c.username) DESC, c.id DESC";
        break;
      case "updated_desc":
        orderBy = "lc.updated_at DESC NULLS LAST, c.id DESC";
        break;
      case "followers_desc":
      default:
        orderBy = "c.followers_count DESC NULLS LAST, c.id DESC";
        break;
    }

    // Always scope by workspace
    const whereClauses = [
      "lc.list_id = $1",
      "lc.workspace_id = $2",
      "c.workspace_id = $2",
    ];
    const values = [listId, workspaceId];
    let p = 3;

    if (status !== "all") {
      whereClauses.push(`lc.status = $${p}`);
      values.push(status);
      p += 1;
    }

    if (search) {
      whereClauses.push(
        `(LOWER(c.username) LIKE LOWER($${p}) OR LOWER(c.full_name) LIKE LOWER($${p}))`,
      );
      values.push(`%${search}%`);
      p += 1;
    }

    const whereSql = whereClauses.join(" AND ");

    const countRows = await sql(
      `SELECT COUNT(*) AS cnt
       FROM list_creators lc
       JOIN creators c ON c.id = lc.creator_id
       WHERE ${whereSql}`,
      values,
    );

    const total = Number(countRows[0]?.cnt || 0);

    const offset = (page - 1) * pageSize;
    const queryWithPagingValues = [...values, pageSize, offset];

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
         c.full_name,
         c.profile_image_url,
         c.bio,
         c.note AS creator_note,
         c.labels,
         c.followers_count,
         c.follows_count,
         c.ff_ratio,
         c.has_latest12,
         c.latest12_fetched_at,
         lc.status,
         lc.note,
         lc.updated_at,
         COALESCE(lc_cnt.list_count, 0) AS list_count
       FROM list_creators lc
       JOIN creators c ON c.id = lc.creator_id
       LEFT JOIN list_counts lc_cnt ON lc_cnt.creator_id = c.id
       WHERE ${whereSql}
       ORDER BY ${orderBy}
       LIMIT $${p} OFFSET $${p + 1}`,
      queryWithPagingValues,
    );

    const items = rows.map((r) => ({
      id: r.id,
      platform: r.platform,
      username: r.username,
      fullName: r.full_name,
      profileImageUrl: r.profile_image_url,
      bio: r.bio,
      labels: Array.isArray(r.labels) ? r.labels : [],
      followersCount: r.followers_count,
      followsCount: r.follows_count,
      ffRatio: r.ff_ratio,
      hasLatest12: Boolean(r.has_latest12),
      latest12FetchedAt: r.latest12_fetched_at,
      judgementStatus: r.status,
      judgementNote: r.note,
      status: r.status,
      // ✅ creators.note は管理用ノート。list_creators.note は judgementNote として保持。
      note: r.creator_note,
      membershipUpdatedAt: r.updated_at,
      listCount: Number(r.list_count || 0),
    }));

    return Response.json({
      success: true,
      data: { items, total, page, pageSize },
    });
  } catch (error) {
    console.error("List creators GET error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "LIST_CREATORS_FETCH_FAILED",
          message:
            error?.message ||
            "リストのクリエイター一覧の取得に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}

// POST /api/lists/:id/creators
// body: { creatorIds: number[] }
export async function POST(request, { params }) {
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
          error: { code: "INVALID_LIST_ID", message: "リストIDが不正です。" },
        },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const creatorIds = Array.isArray(body?.creatorIds) ? body.creatorIds : [];

    const normalizedIds = Array.from(
      new Set(
        creatorIds
          .map((id) => Number(id))
          .filter((id) => Number.isFinite(id) && id > 0),
      ),
    );

    if (!normalizedIds.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_INPUT",
            message: "creatorIds が指定されていません。",
          },
        },
        { status: 400 },
      );
    }

    const listRows = await sql(
      "SELECT id FROM lists WHERE id = $1 AND workspace_id = $2",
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

    // ✅ A案（安全・最小）：UNNEST で一括INSERT（SQL巨大化を防ぐ）
    await sql(
      `INSERT INTO list_creators (list_id, creator_id, workspace_id)
       SELECT $1, x, $2
       FROM UNNEST($3::bigint[]) AS t(x)
       ON CONFLICT (list_id, creator_id) DO NOTHING`,
      [listId, workspaceId, normalizedIds],
    );

    await sql(
      "UPDATE lists SET updated_at = now() WHERE id = $1 AND workspace_id = $2",
      [listId, workspaceId],
    );

    return Response.json({ success: true, data: { listId } });
  } catch (error) {
    console.error("List creators POST error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "LIST_CREATORS_ADD_FAILED",
          message:
            error?.message ||
            "リストへのクリエイター追加に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}

// PATCH /api/lists/:id/creators
// body:
// - { action: "add"|"remove", creatorIds: number[] }
// - { action: "update_note", creatorId: number|string, note: string }
export async function PATCH(request, { params }) {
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
          error: { code: "INVALID_LIST_ID", message: "リストIDが不正です。" },
        },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "").trim();

    // ✅ update list_creators.note (judgement reason memo)
    if (action === "update_note") {
      const rawCreatorId = body?.creatorId;
      const creatorId = Number(rawCreatorId);
      const note = typeof body?.note === "string" ? body.note : "";

      if (!rawCreatorId || Number.isNaN(creatorId)) {
        return Response.json(
          {
            success: false,
            error: {
              code: "INVALID_CREATOR_ID",
              message: "クリエイターIDが不正です。",
            },
          },
          { status: 400 },
        );
      }

      const listRows = await sql(
        "SELECT id FROM lists WHERE id = $1 AND workspace_id = $2",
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

      const membershipRows = await sql(
        `SELECT list_id, creator_id
         FROM list_creators
         WHERE list_id = $1 AND creator_id = $2 AND workspace_id = $3`,
        [listId, creatorId, workspaceId],
      );

      if (!membershipRows.length) {
        return Response.json(
          {
            success: false,
            error: {
              code: "MEMBERSHIP_NOT_FOUND",
              message:
                "このリストには指定されたクリエイターが含まれていません。",
            },
          },
          { status: 404 },
        );
      }

      const rows = await sql(
        `UPDATE list_creators
         SET note = $1,
             updated_at = now(),
             last_updated_via = 'owner',
             last_updated_ip = NULL
         WHERE list_id = $2 AND creator_id = $3 AND workspace_id = $4
           AND note IS DISTINCT FROM $1
         RETURNING list_id, creator_id, note, updated_at`,
        [note, listId, creatorId, workspaceId],
      );

      if (rows.length > 0) {
        await sql(
          "UPDATE lists SET updated_at = now() WHERE id = $1 AND workspace_id = $2",
          [listId, workspaceId],
        );
        const row = rows[0];
        return Response.json({
          success: true,
          data: {
            listId: row.list_id,
            creatorId: row.creator_id,
            note: row.note,
            updatedAt: row.updated_at,
            changed: true,
          },
        });
      }

      return Response.json({
        success: true,
        data: {
          listId,
          creatorId,
          note,
          changed: false,
        },
      });
    }

    const creatorIds = Array.isArray(body?.creatorIds) ? body.creatorIds : [];

    const normalizedIds = Array.from(
      new Set(
        creatorIds
          .map((id) => Number(id))
          .filter((id) => Number.isFinite(id) && id > 0),
      ),
    );

    if (!normalizedIds.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_INPUT",
            message: "creatorIds が指定されていません。",
          },
        },
        { status: 400 },
      );
    }

    if (action !== "add" && action !== "remove") {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_ACTION",
            message: 'action は "add" または "remove" を指定してください。',
          },
        },
        { status: 400 },
      );
    }

    const listRows = await sql(
      "SELECT id FROM lists WHERE id = $1 AND workspace_id = $2",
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

    if (action === "add") {
      // ✅ A案（安全・最小）：UNNEST で一括INSERT（SQL巨大化を防ぐ）
      await sql(
        `INSERT INTO list_creators (list_id, creator_id, workspace_id)
         SELECT $1, x, $2
         FROM UNNEST($3::bigint[]) AS t(x)
         ON CONFLICT (list_id, creator_id) DO NOTHING`,
        [listId, workspaceId, normalizedIds],
      );
    } else {
      await sql(
        `DELETE FROM list_creators
         WHERE list_id = $1 AND workspace_id = $2 AND creator_id = ANY($3::bigint[])`,
        [listId, workspaceId, normalizedIds],
      );
    }

    await sql(
      "UPDATE lists SET updated_at = now() WHERE id = $1 AND workspace_id = $2",
      [listId, workspaceId],
    );

    return Response.json({
      success: true,
      data: { listId, action, updatedCount: normalizedIds.length },
    });
  } catch (error) {
    console.error("List creators PATCH error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "LIST_CREATORS_PATCH_FAILED",
          message:
            error?.message ||
            "リストのクリエイター更新に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
