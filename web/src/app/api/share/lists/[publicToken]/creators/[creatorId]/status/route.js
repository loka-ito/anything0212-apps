import sql from "@/app/api/utils/sql";
import { ensureListsSchema } from "@/app/api/lists/route";

const ALLOWED_STATUSES = new Set(["unreviewed", "ok", "ng", "hold"]);

// 非常にシンプルなインメモリレートリミット
// サーバレス環境ではインスタンス間で共有されない点に注意（最小ガード目的）
const RATE_LIMIT_WINDOW_MS = 60_000; // 1分
const RATE_LIMIT_MAX = 60; // 1 IP あたり 60 req/分
const rateLimitBuckets = new Map();

function getClientIp(request) {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    return xff.split(",")[0].trim();
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "unknown";
}

function checkRateLimit(request) {
  const ip = getClientIp(request);
  const now = Date.now();
  const bucket = rateLimitBuckets.get(ip) || {
    count: 0,
    resetAt: now + RATE_LIMIT_WINDOW_MS,
  };

  if (now > bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + RATE_LIMIT_WINDOW_MS;
  }

  if (bucket.count >= RATE_LIMIT_MAX) {
    rateLimitBuckets.set(ip, bucket);
    return {
      ok: false,
      response: Response.json(
        {
          success: false,
          error: {
            code: "RATE_LIMITED",
            message:
              "リクエストが多すぎます。しばらく待ってからお試しください。",
          },
        },
        { status: 429 },
      ),
    };
  }

  bucket.count += 1;
  rateLimitBuckets.set(ip, bucket);
  return { ok: true, ip };
}

// PATCH /api/share/lists/:publicToken/creators/:creatorId/status
// body: { status: "unreviewed"|"ok"|"ng"|"hold" }
// 認証不要だが、public_token と creator_id の組み合わせが存在する場合のみ許可する
export async function PATCH(request, { params }) {
  try {
    await ensureListsSchema();

    // Public 経由の更新は簡易レートリミットをかける
    const rate = checkRateLimit(request);
    if (!rate.ok) return rate.response;

    const token = (params?.publicToken || "").trim();
    const rawCreatorId = params?.creatorId;
    const creatorId = Number(rawCreatorId);

    if (!token) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_TOKEN",
            message: "公開トークンが不正です。",
          },
        },
        { status: 400 },
      );
    }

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

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("application/json")) {
      return Response.json(
        {
          success: false,
          error: {
            code: "UNSUPPORTED_MEDIA_TYPE",
            message:
              "Content-Type: application/json のみサポートされています。",
          },
        },
        { status: 415 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const status = (body?.status || "").trim();

    if (!ALLOWED_STATUSES.has(status)) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_STATUS",
            message:
              "status は unreviewed / ok / ng / hold のいずれかを指定してください。",
          },
        },
        { status: 400 },
      );
    }

    // public_token から list_id を引く
    const listRows = await sql(
      `SELECT id
       FROM lists
       WHERE public_token = $1`,
      [token],
    );

    if (!listRows.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "LIST_NOT_FOUND",
            message: "この公開URLに対応するリストが見つかりません。",
          },
        },
        { status: 404 },
      );
    }

    const listId = listRows[0].id;

    const membershipRows = await sql(
      `SELECT list_id, creator_id
       FROM list_creators
       WHERE list_id = $1 AND creator_id = $2`,
      [listId, creatorId],
    );

    if (!membershipRows.length) {
      return Response.json(
        {
          success: false,
          error: {
            code: "MEMBERSHIP_NOT_FOUND",
            message: "このリストには指定されたクリエイターが含まれていません。",
          },
        },
        { status: 404 },
      );
    }

    const clientIp = rate.ip || null;

    const rows = await sql(
      `UPDATE list_creators
       SET status = $1,
           updated_at = now(),
           last_updated_via = 'public',
           last_updated_ip = $4
       WHERE list_id = $2 AND creator_id = $3 AND status IS DISTINCT FROM $1
       RETURNING list_id, creator_id, status, updated_at`,
      [status, listId, creatorId, clientIp],
    );

    // 実際に変更があった場合のみ lists.updated_at を更新
    if (rows.length > 0) {
      await sql("UPDATE lists SET updated_at = now() WHERE id = $1", [listId]);
      const row = rows[0];

      return Response.json({
        success: true,
        data: {
          listId: row.list_id,
          creatorId: row.creator_id,
          status: row.status,
          updatedAt: row.updated_at,
          changed: true,
        },
      });
    }

    // 同じ status への更新は no-op として成功扱い
    return Response.json({
      success: true,
      data: {
        listId,
        creatorId,
        status,
        changed: false,
      },
    });
  } catch (error) {
    console.error("Public list creator status PATCH error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "PUBLIC_LIST_CREATOR_STATUS_FAILED",
          message:
            error?.message ||
            "ステータス更新に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
