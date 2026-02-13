import sql from "@/app/api/utils/sql";
import { ensureListsSchema } from "@/app/api/lists/route";

function jsonError(status, code, message) {
  return Response.json(
    {
      success: false,
      error: {
        code,
        message,
      },
    },
    { status },
  );
}

function toPositiveInt(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.trunc(n);
}

export async function resolvePublicListCreatorContext(params) {
  await ensureListsSchema();

  const token = String(params?.publicToken || "").trim();
  if (!token) {
    return {
      ok: false,
      response: jsonError(400, "INVALID_TOKEN", "公開トークンが不正です。"),
    };
  }

  const creatorId = toPositiveInt(params?.creatorId);
  if (!creatorId) {
    return {
      ok: false,
      response: jsonError(
        400,
        "INVALID_CREATOR_ID",
        "有効なクリエイターIDを指定してください。",
      ),
    };
  }

  const listRows = await sql(
    `SELECT id, workspace_id
     FROM lists
     WHERE public_token = $1`,
    [token],
  );

  if (!listRows.length) {
    return {
      ok: false,
      response: jsonError(
        404,
        "LIST_NOT_FOUND",
        "この公開URLに対応するリストが見つかりません。",
      ),
    };
  }

  const listId = toPositiveInt(listRows[0]?.id);
  const workspaceId = toPositiveInt(listRows[0]?.workspace_id);

  if (!listId) {
    return {
      ok: false,
      response: jsonError(
        500,
        "LIST_CONTEXT_INVALID",
        "公開リスト情報の解決に失敗しました。",
      ),
    };
  }

  const membershipRows = await sql(
    `SELECT 1
     FROM list_creators
     WHERE list_id = $1
       AND creator_id = $2
       AND ($3::bigint IS NULL OR workspace_id = $3)
     LIMIT 1`,
    [listId, creatorId, workspaceId],
  );

  if (!membershipRows.length) {
    return {
      ok: false,
      response: jsonError(
        404,
        "MEMBERSHIP_NOT_FOUND",
        "このリストには指定されたクリエイターが含まれていません。",
      ),
    };
  }

  return {
    ok: true,
    token,
    listId,
    workspaceId,
    creatorId,
  };
}
