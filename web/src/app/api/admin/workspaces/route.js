import sql from "@/app/api/utils/sql";
import { requireAdmin } from "@/app/api/utils/adminGuard";

// GET /api/admin/workspaces
// Query:
// - page (default 1)
// - pageSize (default 50, max 200)
// - search (optional: matches workspace name or id)
export async function GET(request) {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  try {
    const { searchParams } = new URL(request.url);

    const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
    const pageSizeRaw = parseInt(searchParams.get("pageSize") || "50", 10);
    const pageSize = Math.min(Math.max(pageSizeRaw || 50, 1), 200);
    const offset = (page - 1) * pageSize;

    const search = (searchParams.get("search") || "").trim();

    const whereClauses = [];
    const values = [];
    let p = 1;

    if (search) {
      const n = Number(search);
      if (Number.isFinite(n) && n > 0) {
        whereClauses.push(`w.id = $${p}`);
        values.push(n);
        p += 1;
      } else {
        whereClauses.push(`LOWER(w.name) LIKE LOWER($${p})`);
        values.push(`%${search}%`);
        p += 1;
      }
    }

    const whereSql = whereClauses.length
      ? `WHERE ${whereClauses.join(" AND ")}`
      : "";

    // NOTE: credit_events は先に workspace_id ごとに集計してから JOIN する（JOINによる二重計上防止）
    const listSql = `WITH owner_emails AS (
        -- "表示用" の owner を1人だけ選ぶ（email表示のため）
        SELECT wm.workspace_id, MIN(wm.user_id) AS owner_user_id
        FROM workspace_members wm
        WHERE wm.role = 'owner'
        GROUP BY wm.workspace_id
      ),
      ce_agg AS (
        SELECT
          workspace_id,
          COALESCE(SUM(credits), 0)::numeric(18,6) AS balance,
          COALESCE(
            SUM(
              CASE
                WHEN credits < 0
                 AND created_at >= date_trunc('month', now())
                THEN -credits
                ELSE 0
              END
            ),
            0
          )::numeric(18,6) AS this_month_usage
        FROM credit_events
        GROUP BY workspace_id
      )
      SELECT
        w.id,
        w.name,
        w.system_key AS "systemKey",
        w.created_at AS "createdAt",
        w.updated_at AS "updatedAt",
        oe.owner_user_id AS "ownerUserId",
        au.email AS "ownerEmail",
        -- ✅ adminがこのworkspaceのownerかどうか（複数ownerでも正しく判定できる）
        EXISTS (
          SELECT 1
          FROM workspace_members wm2
          WHERE wm2.workspace_id = w.id
            AND wm2.role = 'owner'
            AND wm2.user_id = $${p}
          LIMIT 1
        ) AS "viewerIsOwner",
        ws.status AS "subscriptionStatus",
        ws.plan_id AS "planId",
        p.code AS "planCode",
        p.name AS "planName",
        COALESCE(ce.balance, 0)::numeric(18,6) AS balance,
        COALESCE(ce.this_month_usage, 0)::numeric(18,6) AS "thisMonthUsage"
      FROM workspaces w
      LEFT JOIN owner_emails oe ON oe.workspace_id = w.id
      LEFT JOIN auth_users au ON au.id::text = oe.owner_user_id
      LEFT JOIN workspace_subscriptions ws ON ws.workspace_id = w.id
      LEFT JOIN plans p ON p.id = ws.plan_id
      LEFT JOIN ce_agg ce ON ce.workspace_id = w.id
      ${whereSql}
      ORDER BY w.id DESC
      LIMIT $${p + 1} OFFSET $${p + 2}`;

    const countSql = `SELECT COUNT(*)::bigint AS count FROM workspaces w ${whereSql}`;

    const viewerId = admin.userId ? String(admin.userId) : "";

    const [rows, countRows] = await sql.transaction((txn) => [
      txn(listSql, [...values, viewerId, pageSize, offset]),
      txn(countSql, values),
    ]);

    const total = Number(countRows?.[0]?.count || 0);

    return Response.json({
      success: true,
      data: {
        viewer: {
          userId: admin.userId ? String(admin.userId) : null,
          email: admin.email ? String(admin.email) : null,
        },
        items: rows || [],
        total,
        page,
        pageSize,
      },
    });
  } catch (error) {
    console.error("GET /api/admin/workspaces failed", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "ADMIN_WORKSPACES_LIST_FAILED",
          message: error?.message || "workspace 一覧の取得に失敗しました。",
        },
      },
      { status: 500 },
    );
  }
}
