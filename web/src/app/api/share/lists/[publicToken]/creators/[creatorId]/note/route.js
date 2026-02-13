import sql from "@/app/api/utils/sql";
import { ensureListsSchema } from "@/app/api/lists/route";

// Keep statuses in sync with share status API.
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 min
const RATE_LIMIT_MAX = 60; // 60 req/min/IP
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

// PATCH /api/share/lists/:publicToken/creators/:creatorId/note
// body: { note: string } (empty string ok)
// Auth not required; publicToken must map to a list and creator must belong to it.
export async function PATCH(request, { params }) {
  try {
    await ensureListsSchema();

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

    // allow empty string; but require a string-like value
    const noteRaw = body?.note;
    if (noteRaw === undefined) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_NOTE",
            message: "note は文字列で指定してください（空文字可）。",
          },
        },
        { status: 400 },
      );
    }

    const note = String(noteRaw);

    // small sanity limit (DB column is text, but keep payload reasonable)
    if (note.length > 10000) {
      return Response.json(
        {
          success: false,
          error: {
            code: "NOTE_TOO_LONG",
            message: "note が長すぎます（最大 10,000 文字）。",
          },
        },
        { status: 400 },
      );
    }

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

    // Ensure membership exists
    const membershipRows = await sql(
      `SELECT list_id, creator_id, note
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

    // Update only if changed
    const rows = await sql(
      `UPDATE list_creators
       SET note = $1,
           updated_at = now(),
           last_updated_via = 'public',
           last_updated_ip = $4
       WHERE list_id = $2
         AND creator_id = $3
         AND note IS DISTINCT FROM $1
       RETURNING list_id, creator_id, note, updated_at`,
      [note, listId, creatorId, clientIp],
    );

    if (rows.length > 0) {
      await sql("UPDATE lists SET updated_at = now() WHERE id = $1", [listId]);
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

    // no-op update is treated as success
    return Response.json({
      success: true,
      data: {
        listId,
        creatorId,
        note,
        changed: false,
      },
    });
  } catch (error) {
    console.error("Public list creator note PATCH error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "PUBLIC_LIST_CREATOR_NOTE_FAILED",
          message:
            error?.message ||
            "メモの更新に失敗しました。時間をおいて再度お試しください。",
        },
      },
      { status: 500 },
    );
  }
}
