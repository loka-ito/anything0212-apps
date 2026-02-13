const CREATOR_WEBHOOK_PATH = "/api/apify/creator-webhook";

export function buildCreatorWebhookConfig({ baseUrl, runId }) {
  const secret = process.env.APIFY_WEBHOOK_SECRET;
  if (!baseUrl) {
    return {
      ok: false,
      error:
        "Webhook の送信先URL（この実行環境の origin）を取得できないため、Webhook を設定できません。",
    };
  }
  if (!secret) {
    return {
      ok: false,
      error:
        "APIFY_WEBHOOK_SECRET が未設定のため、バックグラウンド保存（Webhook）が有効化できません。",
    };
  }

  const requestUrl = new URL(CREATOR_WEBHOOK_PATH, baseUrl);

  const payloadTemplate = `{"manualRunId":${Number(
    runId,
  )},"eventType":{{eventType}},"createdAt":{{createdAt}},"eventData":{{eventData}},"actorRunId":{{resource.id}},"resource":{{resource}}}`;
  const headersTemplate = JSON.stringify({
    "x-ulka-webhook-secret": secret,
  });

  return {
    ok: true,
    webhookTarget: requestUrl.toString(),
    webhooks: [
      {
        eventTypes: ["ACTOR.RUN.SUCCEEDED"],
        requestUrl: requestUrl.toString(),
        payloadTemplate,
        headersTemplate,
      },
      {
        eventTypes: [
          "ACTOR.RUN.FAILED",
          "ACTOR.RUN.ABORTED",
          "ACTOR.RUN.TIMED_OUT",
        ],
        requestUrl: requestUrl.toString(),
        payloadTemplate,
        headersTemplate,
      },
    ],
  };
}
