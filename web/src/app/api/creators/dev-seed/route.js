import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";
import { devSeedCreator } from "@/app/api/utils/creatorsService";

function isProductionEnv() {
  const env = String(process.env.ENV || "").toLowerCase();
  const nodeEnv = String(process.env.NODE_ENV || "").toLowerCase();
  return env.includes("prod") || nodeEnv === "production";
}

function jsonError(status, code, message, extra = null) {
  return Response.json(
    {
      success: false,
      error: {
        code,
        message,
        ...(extra && typeof extra === "object" ? { extra } : {}),
      },
    },
    { status },
  );
}

// POST /api/creators/dev-seed
// body: { platform: string, username: string, fullName?: string }
// IMPORTANT:
// - Apify非依存のE2E用（dev-only）
// - Workspace確定済みの入口なので requireWorkspaceContext を使う
export async function POST(request) {
  try {
    if (isProductionEnv()) {
      return jsonError(404, "NOT_FOUND", "Not found");
    }

    const ctx = await requireWorkspaceContext(request);
    if (!ctx.ok) return ctx.response;

    const workspaceId = ctx.workspaceId;

    const body = await request.json().catch(() => ({}));
    const platform =
      typeof body?.platform === "string" ? body.platform.trim() : "";
    const username =
      typeof body?.username === "string" ? body.username.trim() : "";
    const fullName =
      typeof body?.fullName === "string" ? body.fullName.trim() : "";

    if (!platform) {
      return jsonError(400, "INVALID_PLATFORM", "platform は必須です。");
    }

    if (!username) {
      return jsonError(400, "INVALID_USERNAME", "username は必須です。");
    }

    const seeded = await devSeedCreator({
      workspaceId,
      platform,
      username,
      fullName,
    });

    if (seeded.action === "existing") {
      return Response.json({
        success: true,
        data: seeded,
      });
    }

    return Response.json(
      {
        success: true,
        data: seeded,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("POST /api/creators/dev-seed error:", error);
    return jsonError(
      500,
      "DEV_SEED_FAILED",
      error?.message || "dev seed に失敗しました。",
    );
  }
}
