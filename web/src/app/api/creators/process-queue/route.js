import { processCreatorsFetchQueueBatch } from "@/app/api/creators/_fetchQueue";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { requireActiveSubscription } from "@/app/api/utils/subscriptionGuard";

let lastHttpRunAtMs = 0;

export async function POST(request) {
  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;
  const workspaceId = ctx.workspaceId;

  // ✅ Day4: paid workspace only
  const sub = await requireActiveSubscription(workspaceId);
  if (!sub.ok) return sub.response;

  const now = Date.now();
  if (now - lastHttpRunAtMs < 1000) {
    return Response.json(
      {
        success: false,
        error: {
          code: "RATE_LIMITED",
          message: "呼び出し頻度が高すぎます（1秒に1回まで）",
        },
      },
      { status: 429 },
    );
  }
  lastHttpRunAtMs = now;

  const url = new URL(request.url);
  const batchSize = Number(url.searchParams.get("batchSize") || "20");
  const concurrency = Number(url.searchParams.get("concurrency") || "10");
  const recoveryMinutes = Number(
    url.searchParams.get("recoveryMinutes") || "15",
  );

  const debug = (url.searchParams.get("debug") || "").trim() === "1";
  const debugLimit = Number(url.searchParams.get("debugLimit") || "30");

  const result = await processCreatorsFetchQueueBatch({
    workspaceId,
    batchSize,
    concurrency,
    recoveryMinutes,
    debug,
    debugLimit,
  });

  if (!result.ok) {
    return Response.json(
      {
        success: false,
        error: { code: "WORKER_FAILED", message: result.error || "failed" },
        data: result,
      },
      { status: 500 },
    );
  }

  return Response.json({ success: true, data: result });
}

export async function GET(request) {
  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;

  return Response.json({ success: true, ok: true });
}
