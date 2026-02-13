import { upload } from "@/app/api/utils/upload";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

const MAX_URLS_PER_REQUEST = 20;
const MAX_URL_LENGTH = 2048;

function isAllowedHttpUrl(value) {
  try {
    const u = new URL(String(value));
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export async function POST(request) {
  const ctx = await requireWorkspaceContext(request);
  if (!ctx.ok) return ctx.response;

  try {
    const body = await request.json();
    const { urls } = body || {};

    if (!Array.isArray(urls) || urls.length === 0) {
      return Response.json({ error: "urls は必須です" }, { status: 400 });
    }
    if (urls.length > MAX_URLS_PER_REQUEST) {
      return Response.json(
        {
          error: `urls は1リクエストあたり最大 ${MAX_URLS_PER_REQUEST} 件です`,
        },
        { status: 400 },
      );
    }

    // Deduplicate incoming urls
    const uniqueUrls = Array.from(
      new Set(
        urls
          .map((u) => (typeof u === "string" ? u.trim() : ""))
          .filter(Boolean),
      ),
    );

    const invalidUrls = uniqueUrls.filter(
      (u) => u.length > MAX_URL_LENGTH || !isAllowedHttpUrl(u),
    );
    if (invalidUrls.length > 0) {
      return Response.json(
        {
          error: "http(s) URLのみ指定できます（長すぎるURLは不可）",
          invalidCount: invalidUrls.length,
        },
        { status: 400 },
      );
    }

    const results = await Promise.allSettled(
      uniqueUrls.map(async (u) => {
        try {
          const { url, mimeType, error } = await upload({ url: u });
          if (error || !url) {
            return { ok: false, originalUrl: u, error: error || "unknown" };
          }
          return { ok: true, originalUrl: u, url, mimeType };
        } catch (e) {
          return {
            ok: false,
            originalUrl: u,
            error: e?.message || "upload failed",
          };
        }
      }),
    );

    const hosted = [];
    const failed = [];

    for (const r of results) {
      if (r.status === "fulfilled") {
        if (r.value.ok) hosted.push(r.value);
        else failed.push(r.value);
      } else {
        failed.push({
          ok: false,
          originalUrl: uniqueUrls[failed.length] || null,
          error: r.reason?.message || "upload rejected",
        });
      }
    }

    return Response.json({ hosted, failed });
  } catch (error) {
    console.error("host-thumbnails error:", error);
    return Response.json(
      { error: error.message || "ホスティングに失敗しました" },
      { status: 500 },
    );
  }
}
