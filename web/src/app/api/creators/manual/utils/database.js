import sql from "@/app/api/utils/sql";

export async function upsertCreatorStrict({
  workspaceId,
  platform,
  username,
  platformUserId,
  fullName,
  bio,
  profileImageUrlHosted,
  externalUrl,
  profileUrl,
  followersCount,
  followsCount,
  postsCount,
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("upsertCreatorStrict: workspaceId is required");
  }

  const p = String(platform || "").toLowerCase();
  const u = String(username || "").trim();
  const puid = String(platformUserId || "").trim();

  if (!p || !u || !puid) {
    throw new Error(
      "upsertCreatorStrict: platform/username/platformUserId is required",
    );
  }

  // 1) by platform_user_id
  const existingByPuid = await sql(
    `SELECT id, is_archived
     FROM creators
     WHERE workspace_id = $1
       AND platform = $2
       AND platform_user_id = $3
     ORDER BY id DESC
     LIMIT 1`,
    [wid, p, puid],
  );

  if (existingByPuid.length) {
    const id = Number(existingByPuid[0].id);

    await sql(
      `UPDATE creators
       SET username = COALESCE($3, username),
           full_name = COALESCE($4, full_name),
           profile_image_url = COALESCE($5, profile_image_url),
           bio = COALESCE($6, bio),
           external_url = COALESCE($7, external_url),
           profile_url = COALESCE($8, profile_url),
           followers_count = COALESCE($9, followers_count),
           follows_count = COALESCE($10, follows_count),
           posts_count = COALESCE($11, posts_count),
           is_archived = FALSE,
           archived_at = NULL,
           archived_by = NULL,
           updated_at = now(),
           last_fetched_at = now()
       WHERE workspace_id = $1 AND id = $2`,
      [
        wid,
        id,
        u,
        fullName,
        profileImageUrlHosted,
        bio,
        externalUrl,
        profileUrl,
        followersCount,
        followsCount,
        postsCount,
      ],
    );

    const rows = await sql(
      `SELECT * FROM creators WHERE workspace_id = $1 AND id = $2 LIMIT 1`,
      [wid, id],
    );
    return rows[0] || null;
  }

  // 2) by username (if there is a legacy row with platform_user_id NULL, reuse it)
  const existingByUsername = await sql(
    `SELECT id, platform_user_id
     FROM creators
     WHERE workspace_id = $1
       AND platform = $2
       AND lower(username) = lower($3)
     ORDER BY id DESC
     LIMIT 1`,
    [wid, p, u],
  );

  if (existingByUsername.length) {
    const id = Number(existingByUsername[0].id);
    const existingPuid = existingByUsername[0].platform_user_id
      ? String(existingByUsername[0].platform_user_id)
      : null;

    // If legacy had NULL platform_user_id, fill it.
    const nextPuid = existingPuid || puid;

    await sql(
      `UPDATE creators
       SET platform_user_id = $3,
           username = COALESCE($4, username),
           full_name = COALESCE($5, full_name),
           profile_image_url = COALESCE($6, profile_image_url),
           bio = COALESCE($7, bio),
           external_url = COALESCE($8, external_url),
           profile_url = COALESCE($9, profile_url),
           followers_count = COALESCE($10, followers_count),
           follows_count = COALESCE($11, follows_count),
           posts_count = COALESCE($12, posts_count),
           is_archived = FALSE,
           archived_at = NULL,
           archived_by = NULL,
           updated_at = now(),
           last_fetched_at = now()
       WHERE workspace_id = $1 AND id = $2`,
      [
        wid,
        id,
        nextPuid,
        u,
        fullName,
        profileImageUrlHosted,
        bio,
        externalUrl,
        profileUrl,
        followersCount,
        followsCount,
        postsCount,
      ],
    );

    const rows = await sql(
      `SELECT * FROM creators WHERE workspace_id = $1 AND id = $2 LIMIT 1`,
      [wid, id],
    );
    return rows[0] || null;
  }

  // 3) insert
  const inserted = await sql(
    `INSERT INTO creators (
       workspace_id,
       platform,
       platform_user_id,
       username,
       full_name,
       profile_image_url,
       bio,
       external_url,
       profile_url,
       followers_count,
       follows_count,
       posts_count,
       created_at,
       updated_at,
       last_fetched_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,
       now(), now(), now()
     )
     RETURNING *`,
    [
      wid,
      p,
      puid,
      u,
      fullName,
      profileImageUrlHosted,
      bio,
      externalUrl,
      profileUrl,
      followersCount,
      followsCount,
      postsCount,
    ],
  );

  return inserted[0] || null;
}

export async function createSearchRunManual({
  workspaceId,
  searchQuery,
  results,
  creators,
  status,
  errorMessage,
  creatorId,
  apifyRunId,
  jobPayload,
  billingScope = "creators", // ✅ NEW: デフォルト='creators'（手動追加RUNはクリエイター課金）
  blockReason = null, // ✅ NEW: blocked 時の理由
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("createSearchRunManual: workspaceId is required");
  }

  // ✅ queued/running/saving は「未完了」扱い
  const st = String(status || "")
    .toLowerCase()
    .trim();
  const isInProgress = st === "queued" || st === "running" || st === "saving";

  const inserted = await sql(
    `INSERT INTO search_runs (
       workspace_id,
       search_type,
       search_query,
       results,
       creators,
       status,
       error_message,
       creator_id,
       apify_run_id,
       job_payload,
       billing_scope,
       block_reason,
       job_started_at,
       job_completed_at,
       job_updated_at
     ) VALUES (
       $1,
       'manual_register',
       $2,
       $3::jsonb,
       $4::jsonb,
       $5,
       $6,
       $7,
       $8,
       $9::jsonb,
       $10,
       $11,
       now(),
       CASE WHEN $12::boolean THEN NULL ELSE now() END,
       now()
     )
     RETURNING id`,
    [
      wid,
      searchQuery,
      JSON.stringify(results || []),
      JSON.stringify(creators || []),
      status,
      errorMessage || null,
      creatorId || null,
      apifyRunId || null,
      JSON.stringify(jobPayload || {}),
      billingScope,
      blockReason,
      isInProgress,
    ],
  );

  return inserted?.[0]?.id ? Number(inserted[0].id) : null;
}

// ✅ 必須仕様A-2: run.created_at を相対時刻の基準にするため、先に run を作って created_at を取る
export async function createSearchRunManualRunning({
  workspaceId,
  searchQuery,
  creatorId,
  apifyRunId,
  jobPayload,
  billingScope = "creators", // ✅ NEW: デフォルト='creators'（手動追加RUNはクリエイター課金）
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("createSearchRunManualRunning: workspaceId is required");
  }

  const inserted = await sql(
    `INSERT INTO search_runs (
       workspace_id,
       search_type,
       search_query,
       results,
       creators,
       status,
       error_message,
       creator_id,
       apify_run_id,
       job_payload,
       billing_scope,
       job_started_at,
       job_completed_at,
       job_updated_at
     ) VALUES (
       $1,
       'manual_register',
       $2,
       '[]'::jsonb,
       '[]'::jsonb,
       'running',
       NULL,
       $3,
       $4,
       $5::jsonb,
       $6,
       now(),
       NULL,
       now()
     )
     RETURNING id, created_at`,
    [
      wid,
      searchQuery,
      creatorId || null,
      apifyRunId || null,
      JSON.stringify(jobPayload || {}),
      billingScope,
    ],
  );

  const row = inserted?.[0] || null;
  return row?.id ? { id: Number(row.id), createdAt: row.created_at } : null;
}

export async function completeSearchRunManual({
  workspaceId,
  runId,
  results,
  creators,
  status,
  errorMessage,
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("completeSearchRunManual: workspaceId is required");
  }

  const id = Number(runId);
  if (!Number.isFinite(id) || id <= 0) {
    throw new Error("completeSearchRunManual: runId is required");
  }

  await sql(
    `UPDATE search_runs
     SET results = $3::jsonb,
         creators = $4::jsonb,
         status = $5,
         error_message = $6,
         job_completed_at = CASE WHEN $5 = 'running' THEN NULL ELSE now() END,
         job_updated_at = now()
     WHERE workspace_id = $1 AND id = $2`,
    [
      wid,
      id,
      JSON.stringify(results || []),
      JSON.stringify(creators || []),
      status,
      errorMessage || null,
    ],
  );

  return true;
}
