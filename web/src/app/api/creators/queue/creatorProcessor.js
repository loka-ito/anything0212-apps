import sql from "@/app/api/utils/sql";
import { normalizeUsername } from "./validation";
import {
  replaceLatest12Posts,
  updateLatest12Aggregates,
} from "./latest12Posts";
import { mergeCreatorReferences } from "./creatorMerge";

// ✅ NEW: processOneCreatorWithProfile updates DB using a pre-fetched + hosted profile
export async function processOneCreatorWithProfile({
  workspaceId,
  creatorId,
  requestedUsername,
  profile,
  runId = null,
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("processOneCreatorWithProfile: workspaceId is required");
  }

  const platform = "instagram";
  const normalizedUsername = normalizeUsername(requestedUsername);
  if (!normalizedUsername) {
    throw new Error("username が空です");
  }

  if (!profile) {
    throw new Error("プロフィール情報を取得できませんでした。");
  }

  const platformUserId =
    profile?.platformUserId ||
    profile?.userId ||
    profile?.id ||
    profile?.pk ||
    profile?.pkId ||
    null;

  const apifyUsername = normalizeUsername(
    profile.username || normalizedUsername,
  );
  const relatedProfiles = Array.isArray(profile.relatedProfiles)
    ? profile.relatedProfiles
    : [];
  const latestPosts = Array.isArray(profile.latestPosts)
    ? profile.latestPosts.slice(0, 12)
    : [];

  if (!latestPosts.length) {
    throw new Error("Latest12投稿が取得できませんでした。");
  }

  const followers =
    profile.followersCount != null ? Number(profile.followersCount) : null;
  const follows =
    profile.followsCount != null ? Number(profile.followsCount) : null;
  const postsCount =
    profile.postsCount != null ? Number(profile.postsCount) : null;
  const ffRatio =
    Number.isFinite(followers) && Number.isFinite(follows) && followers > 0
      ? (follows / followers) * 100
      : null;

  // platform_user_id が取れた場合は、以後は platform_user_id を最優先
  let targetCreatorId = creatorId;
  let mergedFromId = null;

  if (platformUserId) {
    const existing = await sql(
      `SELECT id, is_archived
       FROM creators
       WHERE workspace_id = $1
         AND platform = $2
         AND platform_user_id = $3
         AND id <> $4
       ORDER BY id DESC
       LIMIT 1`,
      [wid, platform, String(platformUserId), creatorId],
    );

    if (existing.length) {
      targetCreatorId = Number(existing[0].id);
      mergedFromId = creatorId;

      await mergeCreatorReferences({
        workspaceId: wid,
        fromCreatorId: creatorId,
        toCreatorId: targetCreatorId,
      });

      await sql(
        `UPDATE creators
         SET is_archived = FALSE,
             archived_at = NULL,
             archived_by = NULL,
             updated_at = now()
         WHERE workspace_id = $2 AND id = $1`,
        [targetCreatorId, wid],
      );
    }
  }

  await replaceLatest12Posts({
    workspaceId: wid,
    creatorId: targetCreatorId,
    platform,
    latestPosts,
  });

  await sql(
    `UPDATE creators
     SET platform_user_id = COALESCE($2, platform_user_id),
         username = $3,
         full_name = $4,
         profile_image_url = $5,
         bio = $6,
         external_url = $7,
         followers_count = $8,
         follows_count = $9,
         posts_count = $10,
         ff_ratio = $11,
         related_profiles = $12::jsonb,
         profile_url = $13,
         last_fetched_at = now(),
         updated_at = now(),
         has_latest12 = true,
         latest12_fetched_at = now(),
         fetch_status = 'succeeded',
         fetch_error = NULL,
         fetch_completed_at = now()
     WHERE workspace_id = $14 AND id = $1`,
    [
      targetCreatorId,
      platformUserId ? String(platformUserId) : null,
      apifyUsername || normalizedUsername,
      profile.fullName || null,
      profile.profilePicUrlHD ||
        profile.profilePicUrl ||
        profile.profile_pic_url ||
        null,
      profile.biography || null,
      profile.externalUrl || null,
      Number.isFinite(followers) ? followers : null,
      Number.isFinite(follows) ? follows : null,
      Number.isFinite(postsCount) ? postsCount : null,
      ffRatio,
      JSON.stringify(relatedProfiles),
      apifyUsername ? `https://www.instagram.com/${apifyUsername}/` : null,
      wid,
    ],
  );

  await updateLatest12Aggregates(wid, targetCreatorId);

  if (mergedFromId) {
    await sql(`DELETE FROM creators WHERE workspace_id = $2 AND id = $1`, [
      mergedFromId,
      wid,
    ]);
  }

  // {{ add: insert into run_creators on success if runId provided }}
  const rid = Number(runId);
  if (Number.isFinite(rid) && rid > 0) {
    try {
      await sql(
        `INSERT INTO run_creators (
           run_id,
           workspace_id,
           creator_id,
           platform,
           username,
           created_at
         ) VALUES (
           $1,$2,$3,$4,$5,now()
         )
         ON CONFLICT (run_id, creator_id)
         WHERE (creator_id IS NOT NULL)
         DO NOTHING`,
        [
          rid,
          wid,
          targetCreatorId,
          platform,
          apifyUsername || normalizedUsername,
        ],
      );
    } catch (e) {
      console.error(
        "processOneCreatorWithProfile: failed to insert run_creators",
        e,
      );
    }
  }

  return {
    targetCreatorId,
    mergedFromId,
    username: apifyUsername || normalizedUsername,
  };
}
