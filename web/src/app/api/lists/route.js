import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

let schemaEnsured = false;

export async function ensureListsSchema() {
  if (schemaEnsured) return;

  await sql.transaction((txn) => [
    txn`CREATE TABLE IF NOT EXISTS lists (
      id BIGSERIAL PRIMARY KEY,
      workspace_id BIGINT,
      name TEXT NOT NULL,
      description TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_by BIGINT,
      public_token TEXT
    )`,
    txn`CREATE TABLE IF NOT EXISTS list_creators (
      list_id BIGINT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
      creator_id BIGINT NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
      workspace_id BIGINT,
      status TEXT NOT NULL DEFAULT 'unreviewed',
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (list_id, creator_id)
    )`,
    // 既存環境でも安全に追加
    txn`ALTER TABLE lists ADD COLUMN IF NOT EXISTS workspace_id BIGINT`,
    txn`ALTER TABLE list_creators ADD COLUMN IF NOT EXISTS workspace_id BIGINT`,
    txn`ALTER TABLE list_creators ADD COLUMN IF NOT EXISTS last_updated_via TEXT`,
    txn`ALTER TABLE list_creators ADD COLUMN IF NOT EXISTS last_updated_ip TEXT`,
    txn`CREATE UNIQUE INDEX IF NOT EXISTS idx_lists_public_token ON lists(public_token)`,
    txn`CREATE INDEX IF NOT EXISTS idx_list_creators_creator_id ON list_creators(creator_id)`,
    txn`CREATE INDEX IF NOT EXISTS idx_lists_workspace_id ON lists(workspace_id)`,
  ]);

  schemaEnsured = true;
}

// GET /api/lists?page=&pageSize=&sort=
export async function GET(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    await ensureListsSchema();

    const { searchParams } = new URL(request.url);
    const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
    const pageSize = Math.min(
      Math.max(parseInt(searchParams.get("pageSize") || "50", 10), 1),
      200,
    );
    const sort = (searchParams.get("sort") || "updated_desc").toLowerCase();

    let orderBy = "l.updated_at DESC";
    switch (sort) {
      case "updated_asc":
        orderBy = "l.updated_at ASC";
        break;
      case "name_asc":
        orderBy = "l.name ASC";
        break;
      case "name_desc":
        orderBy = "l.name DESC";
        break;
      case "created_desc":
        orderBy = "l.created_at DESC";
        break;
      case "created_asc":
        orderBy = "l.created_at ASC";
        break;
      default:
        orderBy = "l.updated_at DESC";
    }

    const offset = (page - 1) * pageSize;

    const countRows = await sql(
      "SELECT COUNT(*)::bigint AS total FROM lists WHERE workspace_id = $1",
      [workspaceId],
    );
    const total = Number(countRows[0]?.total || 0);

    const rows = await sql(
      `SELECT
         l.id,
         l.name,
         l.description,
         l.created_at,
         l.updated_at,
         COUNT(lc.creator_id) AS creator_count,
         COUNT(*) FILTER (WHERE lc.status = 'ok') AS ok_count,
         COUNT(*) FILTER (WHERE lc.status = 'ng') AS ng_count,
         COUNT(*) FILTER (WHERE lc.status = 'hold') AS hold_count,
         COUNT(*) FILTER (WHERE lc.status = 'unreviewed' OR lc.status IS NULL) AS unreviewed_count
       FROM lists l
       LEFT JOIN list_creators lc ON lc.list_id = l.id AND lc.workspace_id = $1
       WHERE l.workspace_id = $1
       GROUP BY l.id
       ORDER BY ${orderBy}
       LIMIT $2 OFFSET $3`,
      [workspaceId, pageSize, offset],
    );

    const items = rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      creatorCount: Number(r.creator_count || 0),
      okCount: Number(r.ok_count || 0),
      ngCount: Number(r.ng_count || 0),
      holdCount: Number(r.hold_count || 0),
      unreviewedCount: Number(r.unreviewed_count || 0),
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
    console.error("Lists GET error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "LISTS_LIST_FAILED",
          message:
            error?.message ||
            "リストの取得に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}

// POST /api/lists
export async function POST(request) {
  try {
    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;
    const workspaceId = ctx.workspaceId;

    await ensureListsSchema();

    const body = await request.json().catch(() => ({}));
    const rawName = (body?.name || "").trim();
    const rawDescription =
      typeof body?.description === "string" ? body.description.trim() : null;

    if (!rawName) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_INPUT",
            message: "リスト名は必須です。",
          },
        },
        { status: 400 },
      );
    }

    // NOTE: created_by は旧スキーマ互換（数値ID前提）。Phase2では安全に NULL のまま。
    const createdBy = null;

    const rows = await sql(
      `INSERT INTO lists (workspace_id, name, description, created_by, public_token)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, description, created_at, updated_at, public_token`,
      [workspaceId, rawName, rawDescription, createdBy, null],
    );

    const row = rows[0];

    return Response.json(
      {
        success: true,
        data: {
          id: row.id,
          name: row.name,
          description: row.description,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          publicToken: row.public_token,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Lists POST error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "LIST_CREATE_FAILED",
          message:
            error?.message ||
            "リストの作成に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
