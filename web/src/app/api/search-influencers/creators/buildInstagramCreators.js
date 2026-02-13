import sql from "@/app/api/utils/sql";
import { fetchInstagramProfiles } from "../platforms/instagram";
import { normalizeProfiles } from "../processors/normalizeProfiles";
import { upsertCreators as upsertCreatorsToDb } from "@/app/api/history/creators/upsert";

function optNumber(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function buildInstagramCreators(
  processedResults,
  platform,
  apiToken,
  workspaceId,
  options = {},
) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("buildInstagramCreators: workspaceId is required");
  }

  const { forceFetchAll = false, chunkSize = 50 } =
    options && typeof options === "object" ? options : {};

  const unameSet = new Set();
  for (const it of processedResults) {
    const u = (it.ownerUsername || "").trim();
    if (u) unameSet.add(u);
  }
  const usernames = Array.from(unameSet);

  // 既存のDBレコードを確認（platform + workspace を考慮）
  let existing = [];
  if (usernames.length > 0) {
    existing = await sql(
      `SELECT id, platform_user_id, username, full_name, bio, external_url, profile_image_url, followers_count, follows_count, posts_count
       FROM creators
       WHERE workspace_id = $1 AND platform = $2 AND lower(username) = ANY($3)`,
      [wid, platform, usernames.map((u) => u.toLowerCase())],
    );
  }
  const existingMap = new Map(
    existing.map((r) => [String(r.username).toLowerCase(), r]),
  );

  const missing = usernames.filter((u) => !existingMap.has(u.toLowerCase()));

  // forceFetchAll=true の場合は「常に」プロフィールを取りに行く（DBに既にあっても再取得）
  // - 落ちた場合は DB 既存を使って継続する
  // - Actor 側の入力制限を避けるため chunk で分割
  const toFetch = forceFetchAll ? usernames : missing;

  let fetchedProfiles = [];
  if (toFetch.length > 0) {
    try {
      const chunks = [];
      const effectiveChunkSize = Number(chunkSize) > 0 ? Number(chunkSize) : 50;

      for (let i = 0; i < toFetch.length; i += effectiveChunkSize) {
        chunks.push(toFetch.slice(i, i + effectiveChunkSize));
      }

      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        try {
          console.log("[buildInstagramCreators] fetch profiles", {
            forceFetchAll,
            platform,
            workspaceId: wid,
            chunkIndex: i,
            chunkCount: chunks.length,
            usernames: chunk,
          });
          const items = await fetchInstagramProfiles(chunk, apiToken);
          const normalized = normalizeProfiles(items, chunk, platform);
          if (Array.isArray(normalized) && normalized.length > 0) {
            fetchedProfiles = fetchedProfiles.concat(normalized);
          }
        } catch (chunkErr) {
          console.error("プロフィール取得に失敗しました (chunk)", {
            message: chunkErr?.message || String(chunkErr),
            usernames: chunk,
          });
          // chunk 単位の失敗は握りつぶして継続（DB fallback で埋める）
        }
      }
    } catch (err) {
      console.error("プロフィール取得に失敗しました", err);
    }
  }

  // creators response
  const creators = [];
  for (const u of usernames) {
    const key = u.toLowerCase();
    const db = existingMap.get(key);
    const fetched = fetchedProfiles.find(
      (p) => String(p.username).toLowerCase() === key,
    );
    if (fetched) {
      creators.push(fetched);
    } else if (db) {
      creators.push({
        username: db.username,
        fullName: db.full_name || "",
        biography: db.bio || "",
        externalUrl: db.external_url || "",
        followersCount: optNumber(db.followers_count),
        followsCount: optNumber(db.follows_count),
        postsCount: optNumber(db.posts_count),
        profilePicUrlHD: db.profile_image_url || null,
        profilePicUrl: db.profile_image_url || null,
        latestPosts: [],
        // 既存レコードから platform_user_id があれば引き継ぐ
        platformUserId: db.platform_user_id || null,
      });
    }
  }

  // ✅ DB upsert は history 側の共通ロジックに寄せる（username-only行との衝突を避ける）
  if (platform === "instagram" && creators.length > 0) {
    await upsertCreatorsToDb(creators, wid, platform);
  }

  return creators;
}
