import sql from "@/app/api/utils/sql";
import { requireWorkspaceContext } from "@/app/api/utils/workspaceGuard";

export async function POST(request) {
  const ctx = await requireWorkspaceContext(request, {
    strict: true,
    requireEmailVerified: false,
  });
  if (!ctx.ok) return ctx.response;
  const workspaceId = ctx.workspaceId;

  try {
    const body = await request.json();
    const { usernames } = body || {};

    if (!Array.isArray(usernames) || usernames.length === 0) {
      return Response.json(
        { error: "usernamesは1件以上の配列で指定してください" },
        { status: 400 },
      );
    }

    const unique = [
      ...new Set(usernames.filter(Boolean).map((u) => String(u).trim())),
    ];
    if (unique.length === 0) {
      return Response.json(
        { error: "有効なユーザー名が見つかりません" },
        { status: 400 },
      );
    }

    // DBから取得（Apifyは呼ばない）
    const rows = await sql(
      `SELECT username, full_name, bio, external_url, profile_image_url, followers_count, follows_count, posts_count
       FROM creators
       WHERE workspace_id = $1
         AND platform = 'instagram'
         AND lower(username) = ANY($2)`,
      [workspaceId, unique.map((u) => u.toLowerCase())],
    );

    const map = new Map(rows.map((r) => [r.username.toLowerCase(), r]));
    const profiles = unique
      .map((u) => {
        const r = map.get(u.toLowerCase());
        if (!r) return null;
        return {
          username: r.username,
          fullName: r.full_name || "",
          biography: r.bio || "",
          externalUrl: r.external_url || "",
          followersCount: Number(r.followers_count || 0) || 0,
          followsCount: Number(r.follows_count || 0) || 0,
          postsCount: Number(r.posts_count || 0) || 0,
          profilePicUrlHD: r.profile_image_url || null,
          profilePicUrl: r.profile_image_url || null,
          latestPosts: [], // 表示時の再取得はしない
        };
      })
      .filter(Boolean);

    return Response.json({ profiles, count: profiles.length });
  } catch (error) {
    console.error("Fetch profiles (DB only) error:", error);
    return Response.json(
      { error: error.message || "プロフィール取得中にエラーが発生しました" },
      { status: 500 },
    );
  }
}
