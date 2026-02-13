import { getToken } from "@auth/core/jwt";
import { isOwnerUserId } from "@/utils/ownerAllowlist";

export async function assertOwner(request) {
  let jwt;
  try {
    jwt = await getToken({
      req: request,
      secret: process.env.AUTH_SECRET,
      secureCookie: !!process.env.AUTH_URL?.startsWith("https"),
    });
  } catch (authError) {
    console.error("Auth error on manual creator:", authError);
    return {
      ok: false,
      status: 500,
      error: {
        code: "AUTH_CHECK_FAILED",
        message: "認証状態の確認中にエラーが発生しました。",
      },
      userId: null,
    };
  }

  const userId = jwt?.sub || null;
  if (!isOwnerUserId(userId)) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "UNAUTHORIZED",
        message: "この操作を行う権限がありません。",
      },
      userId,
    };
  }

  return { ok: true, status: 200, error: null, userId };
}
