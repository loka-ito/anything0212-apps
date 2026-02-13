import sql from "@/app/api/utils/sql";
import { resolvePublicListCreatorContext } from "../_shared";

function normStr(v) {
  return String(v || "").trim();
}

function buildInstagramProfileUrl(username) {
  const u = normStr(username).replace(/^@/, "");
  if (!u) return null;
  return `https://www.instagram.com/${u}/`;
}

function normalizeRelatedProfile(raw) {
  if (!raw || typeof raw !== "object") return null;

  const username =
    normStr(raw.username || raw.userName || raw.handle || raw.profileName) ||
    "";

  const displayName =
    normStr(
      raw.fullName || raw.displayName || raw.name || raw.full_name || "",
    ) || "";

  const platformUserId =
    raw.platformUserId || raw.userId || raw.id || raw.pk || raw.pkId || null;

  const iconUrl =
    normStr(
      raw.profilePicUrlHD ||
        raw.profilePicUrl ||
        raw.profile_pic_url ||
        raw.profile_picture_url ||
        raw.profilePictureUrl ||
        raw.icon_url ||
        raw.iconUrl ||
        "",
    ) || null;

  const profileUrl =
    normStr(raw.profileUrl || raw.url || raw.profile_url || "") ||
    buildInstagramProfileUrl(username);

  if (!username && !profileUrl) return null;

  return {
    username: username.replace(/^@/, ""),
    displayName,
    platformUserId: platformUserId != null ? String(platformUserId) : null,
    iconUrl,
    profileUrl,
  };
}

// GET /api/share/lists/:publicToken/creators/:creatorId/related-profiles
// 認証不要（公開リンク向け）。対象クリエイターが当該リストに含まれる場合のみ取得可能。
export async function GET(_request, { params }) {
  try {
    const ctx = await resolvePublicListCreatorContext(params);
    if (!ctx.ok) return ctx.response;

    const { creatorId, workspaceId } = ctx;

    const rows = await sql(
      `SELECT id, platform, related_profiles
       FROM creators
       WHERE id = $1
         AND ($2::bigint IS NULL OR workspace_id = $2)`,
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

    const creator = rows[0];
    const platform = String(creator.platform || "").toLowerCase();
    if (platform !== "instagram") {
      return Response.json({ success: true, data: { items: [] } });
    }

    const raw = creator.related_profiles;
    const rawArr = Array.isArray(raw)
      ? raw
      : raw && typeof raw === "object" && Array.isArray(raw.items)
        ? raw.items
        : [];

    const normalized = rawArr
      .map(normalizeRelatedProfile)
      .filter(Boolean)
      .slice(0, 200);

    if (normalized.length === 0) {
      return Response.json({ success: true, data: { items: [] } });
    }

    const userIds = normalized.map((x) => x.platformUserId).filter(Boolean);
    const usernames = normalized
      .map((x) => (x.username || "").toLowerCase())
      .filter(Boolean);

    const registeredByUserId = new Map();
    if (userIds.length > 0) {
      const found = await sql(
        `SELECT id, platform_user_id
         FROM creators
         WHERE ($1::bigint IS NULL OR workspace_id = $1)
           AND platform = 'instagram'
           AND platform_user_id = ANY($2)`,
        [workspaceId, userIds],
      );
      for (const r of found) {
        if (r.platform_user_id != null) {
          registeredByUserId.set(String(r.platform_user_id), Number(r.id));
        }
      }
    }

    const registeredByUsername = new Map();
    if (usernames.length > 0) {
      const found = await sql(
        `SELECT id, username
         FROM creators
         WHERE ($1::bigint IS NULL OR workspace_id = $1)
           AND platform = 'instagram'
           AND lower(username) = ANY($2)`,
        [workspaceId, usernames],
      );
      for (const r of found) {
        registeredByUsername.set(
          String(r.username || "").toLowerCase(),
          Number(r.id),
        );
      }
    }

    const items = normalized.map((x) => {
      const keyUserId = x.platformUserId ? String(x.platformUserId) : null;
      const keyUsername = String(x.username || "").toLowerCase();
      const existingId =
        (keyUserId && registeredByUserId.get(keyUserId)) ||
        registeredByUsername.get(keyUsername) ||
        null;

      return {
        ...x,
        isRegistered: !!existingId,
        creatorId: existingId,
      };
    });

    return Response.json({ success: true, data: { items } });
  } catch (error) {
    console.error(
      "GET /api/share/lists/:token/creators/:id/related-profiles error:",
      error,
    );
    return Response.json(
      {
        success: false,
        error: {
          code: "PUBLIC_CREATOR_RELATED_PROFILES_FAILED",
          message: error?.message || "類似アカウントの取得に失敗しました",
        },
      },
      { status: 500 },
    );
  }
}
