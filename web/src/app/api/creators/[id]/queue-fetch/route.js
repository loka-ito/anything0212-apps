import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { requireActiveSubscription } from "@/app/api/utils/subscriptionGuard";
import { processCreatorsFetchQueueBatch } from "@/app/api/creators/_fetchQueue";

// POST /api/creators/:id/queue-fetch
// - 手動追加 or 再取得: fetch_status を queued に戻すだけ（実処理は worker）
export async function POST(request, { params }) {
  const rawId = params?.id;
  const creatorId = Number(rawId);
  if (!rawId || Number.isNaN(creatorId) || creatorId <= 0) {
    return Response.json(
      {
        success: false,
        error: {
          code: "INVALID_CREATOR_ID",
          message: "有効なクリエイターIDではありません。",
        },
      },
      { status: 400 },
    );
  }

  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;
  const workspaceId = ctx.workspaceId;

  // ✅ Day4: paid workspace only
  const sub = await requireActiveSubscription(workspaceId);
  if (!sub.ok) return sub.response;

  try {
    const rows = await sql(
      `UPDATE creators
       SET fetch_status = 'queued',
           fetch_error = NULL,
           fetch_attempts = 0,
           fetch_next_attempt_at = NULL,
           fetch_started_at = NULL,
           fetch_last_attempt_at = NULL,
           fetch_completed_at = NULL,
           updated_at = now()
       WHERE id = $1 AND workspace_id = $2
       RETURNING id, platform, username`,
      [creatorId, workspaceId],
    );

    if (!rows.length) {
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

    // 背景で促進（Phase2: worker側も順次 workspace_id 対応していく）
    setTimeout(() => {
      Promise.resolve()
        .then(() =>
          processCreatorsFetchQueueBatch({
            workspaceId,
            batchSize: 20,
            concurrency: 10,
            recoveryMinutes: 15,
            minIntervalMs: 0,
          }),
        )
        .catch((e) => console.error("queue-fetch: background queue error", e));
    }, 0);

    return Response.json({
      success: true,
      data: {
        id: rows[0].id,
        platform: rows[0].platform,
        username: rows[0].username,
        fetchStatus: "queued",
      },
    });
  } catch (error) {
    console.error("POST /api/creators/[id]/queue-fetch error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "CREATOR_QUEUE_FETCH_FAILED",
          message: error?.message || "再取得のキュー投入に失敗しました",
        },
      },
      { status: 500 },
    );
  }
}
