import { auth } from "@/auth";
import {
  getRunCompletionNotificationConfig,
  setRunCompletionEmailEnabled,
} from "@/app/api/utils/runCompletionNotifications";

function jsonError(status, code, message) {
  return Response.json(
    {
      success: false,
      error: { code, message },
    },
    { status },
  );
}

function getUserIdFromSession(session) {
  const raw = session?.user?.id;
  if (raw == null) return null;
  const userId = String(raw).trim();
  return userId || null;
}

export async function GET() {
  const session = await auth();
  const userId = getUserIdFromSession(session);

  if (!userId) {
    return jsonError(401, "UNAUTHORIZED", "ログインが必要です。");
  }

  try {
    const config = await getRunCompletionNotificationConfig({ userId });

    return Response.json({
      success: true,
      data: {
        userId,
        email: config?.email || null,
        runCompletionEmailEnabled: config?.runCompletionEmailEnabled !== false,
      },
    });
  } catch (e) {
    console.error("GET /api/account/notifications failed", e);
    return jsonError(
      500,
      "NOTIFICATION_SETTINGS_FETCH_FAILED",
      "通知設定の取得に失敗しました。",
    );
  }
}

export async function PATCH(request) {
  const session = await auth();
  const userId = getUserIdFromSession(session);

  if (!userId) {
    return jsonError(401, "UNAUTHORIZED", "ログインが必要です。");
  }

  const body = await request.json().catch(() => ({}));
  if (typeof body?.runCompletionEmailEnabled !== "boolean") {
    return jsonError(
      400,
      "INVALID_INPUT",
      "runCompletionEmailEnabled は boolean で指定してください。",
    );
  }

  try {
    const runCompletionEmailEnabled = await setRunCompletionEmailEnabled({
      userId,
      enabled: body.runCompletionEmailEnabled,
    });

    const config = await getRunCompletionNotificationConfig({ userId });

    return Response.json({
      success: true,
      data: {
        userId,
        email: config?.email || null,
        runCompletionEmailEnabled,
      },
    });
  } catch (e) {
    console.error("PATCH /api/account/notifications failed", e);
    return jsonError(
      500,
      "NOTIFICATION_SETTINGS_UPDATE_FAILED",
      "通知設定の更新に失敗しました。",
    );
  }
}
