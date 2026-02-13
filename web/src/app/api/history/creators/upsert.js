import sql from "@/app/api/utils/sql";

function optNumber(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeOwnerUsername(value) {
  return String(value || "")
    .trim()
    .replace(/^@/, "");
}

function resolveOwnerUsername(result) {
  if (!result || typeof result !== "object") return "";

  const candidates = [
    result.ownerUsername,
    result.channelUsername,
    result.username,
    result.handle,
    result.ownerHandle,
    result.channelName,
    result.channelId,
    result.ownerId,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeOwnerUsername(candidate);
    if (normalized) return normalized;
  }

  return "";
}

// --- NEW: relatedProfiles を creators.related_profiles(jsonb) に保存するためのヘルパー
function getRelatedProfilesJsonMaybe(c) {
  if (!c || typeof c !== "object") {
    return { has: false, json: null };
  }

  const has =
    Object.prototype.hasOwnProperty.call(c, "relatedProfiles") ||
    Object.prototype.hasOwnProperty.call(c, "related_profiles");

  if (!has) {
    return { has: false, json: null };
  }

  const raw = c.relatedProfiles ?? c.related_profiles ?? null;

  const normalized = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray(raw.items)
      ? raw.items
      : raw;

  try {
    return { has: true, json: JSON.stringify(normalized) };
  } catch {
    return { has: true, json: null };
  }
}

// --- NEW: エラー観測用（SQLの先頭だけを残す）
function sqlPreview(text, maxLen = 360) {
  const s = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen) + "...";
}

// --- NEW: このファイル内のSQL実行で「sqlPreview + paramsCount」を必ず例外に付与する
async function sqlObserved(queryText, params, label = null) {
  try {
    return await sql(queryText, params);
  } catch (e) {
    const preview = sqlPreview(queryText, 380);
    const count = Array.isArray(params) ? params.length : 0;

    try {
      e.sqlPreview = preview;
      e.paramsCount = count;
      if (label) {
        e.sqlLabel = label;
      }
    } catch {
      // ignore
    }

    // message にも埋めておく（上位で拾えないケースの保険）
    const suffix = ` | sqlPreview="${preview}" | paramsCount=${count}`;
    try {
      const base = e?.message ? String(e.message) : String(e);
      if (!base.includes("sqlPreview=") || !base.includes("paramsCount=")) {
        e.message = (base + suffix).slice(0, 1800);
      }
    } catch {
      // ignore
    }

    throw e;
  }
}

export async function upsertCreators(creatorsWithUrls, workspaceId, platform) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("upsertCreators: workspaceId is required");
  }

  const creatorIdMap = new Map();

  if (!Array.isArray(creatorsWithUrls) || creatorsWithUrls.length === 0) {
    return creatorIdMap;
  }

  const creatorsWithId = creatorsWithUrls.filter(
    (c) => (c.platformUserId || c.platform_user_id) && c.username,
  );
  const creatorsWithoutId = creatorsWithUrls.filter(
    (c) => !((c.platformUserId || c.platform_user_id) && c.username),
  );

  // Upsert creators with platform_user_id
  // NOTE: creators には (platform, lower(username)) のユニーク制約がある。
  // 以前 platform_user_id が NULL のまま username だけで入っていると、
  // (platform, platform_user_id) の ON CONFLICT では拾えず INSERT が unique violation で落ちる。
  // そのため「まず username で UPDATE → まだ無ければ INSERT」という順にする。
  if (creatorsWithId.length > 0) {
    const usernamesLower = Array.from(
      new Set(
        creatorsWithId
          .map((c) => (c.username || "").trim().toLowerCase())
          .filter(Boolean),
      ),
    );

    let existingByUsername = new Map();
    if (usernamesLower.length > 0) {
      const existingRows = await sqlObserved(
        `SELECT id, lower(username) AS username_lower
         FROM creators
         WHERE workspace_id = $1 AND platform = $2 AND lower(username) = ANY($3)`,
        [wid, platform, usernamesLower],
        "select_existing_by_username",
      );
      existingByUsername = new Map(
        existingRows.map((r) => [String(r.username_lower), r]),
      );
    }

    // 1) 既存は UPDATE（platform_user_id は NULL の時だけ埋める）
    for (const c of creatorsWithId) {
      const username = (c.username || "").trim();
      if (!username) continue;
      const usernameLower = username.toLowerCase();

      if (!existingByUsername.has(usernameLower)) {
        continue;
      }

      const platformUserId = String(c.platformUserId || c.platform_user_id);
      const followers = optNumber(c.followersCount);
      const follows = optNumber(c.followsCount);
      const postsCount = optNumber(c.postsCount);
      const ffRatio =
        followers !== null && follows !== null && followers > 0
          ? (follows / followers) * 100
          : null;

      const related = getRelatedProfilesJsonMaybe(c);

      const updated = await sqlObserved(
        `UPDATE creators
         SET platform_user_id = CASE
               WHEN platform_user_id IS NULL THEN $3
               ELSE platform_user_id
             END,
             full_name = COALESCE($4, full_name),
             profile_image_url = COALESCE($5, profile_image_url),
             bio = COALESCE($6, bio),
             external_url = COALESCE($7, external_url),
             followers_count = COALESCE($8, followers_count),
             follows_count = COALESCE($9, follows_count),
             posts_count = COALESCE($10, posts_count),
             ff_ratio = $11,
             related_profiles = COALESCE($12::jsonb, related_profiles),
             updated_at = now(),
             last_fetched_at = now()
         WHERE workspace_id = $13 AND platform = $1 AND lower(username) = lower($2)
         RETURNING id, lower(username) AS username_lower`,
        [
          platform,
          username,
          platformUserId,
          c.fullName || null,
          c.profilePicUrlHD || c.profilePicUrl || null,
          c.biography || null,
          c.externalUrl || null,
          followers,
          follows,
          postsCount,
          ffRatio,
          related.json,
          wid,
        ],
        "update_creator_by_username",
      );

      if (updated.length > 0) {
        const row = updated[0];
        if (row.username_lower) {
          creatorIdMap.set(row.username_lower, row.id);
        }
      }
    }

    // 2) まだ存在しない username のみ INSERT（batch）
    const values = [];
    const params = [];
    let p = 1;

    for (const c of creatorsWithId) {
      const username = (c.username || "").trim();
      if (!username) continue;

      const usernameLower = username.toLowerCase();
      if (existingByUsername.has(usernameLower)) {
        continue;
      }

      const platformUserId = String(c.platformUserId || c.platform_user_id);
      const followers = optNumber(c.followersCount);
      const follows = optNumber(c.followsCount);
      const postsCount = optNumber(c.postsCount);
      const ffRatio =
        followers !== null && follows !== null && followers > 0
          ? (follows / followers) * 100
          : null;

      const related = getRelatedProfilesJsonMaybe(c);

      // --- FIX: INSERT 側は last_fetched_at を含めているので、VALUES も now() を追加して列数を一致させる
      values.push(
        `($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}::jsonb, now())`,
      );
      params.push(
        wid,
        platform,
        platformUserId,
        username,
        c.fullName || null,
        c.profilePicUrlHD || c.profilePicUrl || null,
        c.biography || null,
        c.externalUrl || null,
        followers,
        follows,
        postsCount,
        ffRatio,
        related.json,
      );
    }

    if (values.length > 0) {
      const upsertSql = `INSERT INTO creators (
         workspace_id,
         platform,
         platform_user_id,
         username,
         full_name,
         profile_image_url,
         bio,
         external_url,
         followers_count,
         follows_count,
         posts_count,
         ff_ratio,
         related_profiles,
         last_fetched_at
       ) VALUES ${values.join(",")}
       ON CONFLICT (workspace_id, platform, platform_user_id) WHERE platform_user_id IS NOT NULL DO UPDATE SET
         full_name = COALESCE(EXCLUDED.full_name, creators.full_name),
         profile_image_url = COALESCE(EXCLUDED.profile_image_url, creators.profile_image_url),
         bio = COALESCE(EXCLUDED.bio, creators.bio),
         external_url = COALESCE(EXCLUDED.external_url, creators.external_url),
         followers_count = COALESCE(EXCLUDED.followers_count, creators.followers_count),
         follows_count = COALESCE(EXCLUDED.follows_count, creators.follows_count),
         posts_count = COALESCE(EXCLUDED.posts_count, creators.posts_count),
         ff_ratio = EXCLUDED.ff_ratio,
         related_profiles = COALESCE(EXCLUDED.related_profiles, creators.related_profiles),
         updated_at = now(),
         last_fetched_at = now()
       RETURNING id, lower(username) AS username_lower`;

      const upsertedCreators = await sqlObserved(
        upsertSql,
        params,
        "insert_upsert_creators_by_platform_user_id",
      );

      for (const row of upsertedCreators) {
        if (row.username_lower) {
          creatorIdMap.set(row.username_lower, row.id);
        }
      }
    }
  }

  // Upsert creators without platform_user_id
  for (const c of creatorsWithoutId) {
    const usernameRaw = (c.username || "").trim();
    if (!usernameRaw) continue;
    const usernameLower = usernameRaw.toLowerCase();

    const followers = optNumber(c.followersCount);
    const follows = optNumber(c.followsCount);
    const postsCount = optNumber(c.postsCount);
    const ffRatio =
      followers !== null && follows !== null && followers > 0
        ? (follows / followers) * 100
        : null;

    const related = getRelatedProfilesJsonMaybe(c);

    const updated = await sqlObserved(
      `UPDATE creators
       SET full_name = COALESCE($3, full_name),
           profile_image_url = COALESCE($4, profile_image_url),
           bio = COALESCE($5, bio),
           external_url = COALESCE($6, external_url),
           followers_count = COALESCE($7, followers_count),
           follows_count = COALESCE($8, follows_count),
           posts_count = COALESCE($9, posts_count),
           ff_ratio = $10,
           related_profiles = COALESCE($11::jsonb, related_profiles),
           updated_at = now(),
           last_fetched_at = now()
       WHERE workspace_id = $12 AND platform = $1 AND lower(username) = lower($2)
       RETURNING id, lower(username) AS username_lower`,
      [
        platform,
        usernameRaw,
        c.fullName || null,
        c.profilePicUrlHD || c.profilePicUrl || null,
        c.biography || null,
        c.externalUrl || null,
        followers,
        follows,
        postsCount,
        ffRatio,
        related.json,
        wid,
      ],
      "update_creator_no_platform_user_id",
    );

    if (updated.length > 0) {
      const row = updated[0];
      if (row.username_lower) {
        creatorIdMap.set(row.username_lower, row.id);
      }
      continue;
    }

    const inserted = await sqlObserved(
      `INSERT INTO creators (
         workspace_id,
         platform,
         platform_user_id,
         username,
         full_name,
         profile_image_url,
         bio,
         external_url,
         followers_count,
         follows_count,
         posts_count,
         ff_ratio,
         related_profiles,
         last_fetched_at
       ) VALUES ($1, $2, NULL, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, now())
       RETURNING id, lower(username) AS username_lower`,
      [
        wid,
        platform,
        usernameRaw,
        c.fullName || null,
        c.profilePicUrlHD || c.profilePicUrl || null,
        c.biography || null,
        c.externalUrl || null,
        followers,
        follows,
        postsCount,
        ffRatio,
        related.json,
      ],
      "insert_creator_no_platform_user_id",
    );

    if (inserted.length > 0 && inserted[0].username_lower) {
      creatorIdMap.set(inserted[0].username_lower, inserted[0].id);
    }
  }

  return creatorIdMap;
}

export async function supplementCreatorIds(
  resultsWithUrls,
  workspaceId,
  platform,
  creatorIdMap,
) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("supplementCreatorIds: workspaceId is required");
  }

  const ownerUsernamesSet = new Set();
  const ownerLowerToRaw = new Map();

  for (const r of resultsWithUrls) {
    const ownerRaw = resolveOwnerUsername(r);
    if (!ownerRaw) {
      continue;
    }

    const lower = ownerRaw.toLowerCase();
    if (!creatorIdMap.has(lower)) {
      ownerUsernamesSet.add(lower);
      if (!ownerLowerToRaw.has(lower)) {
        ownerLowerToRaw.set(lower, ownerRaw);
      }
    }
  }

  if (ownerUsernamesSet.size === 0) {
    return creatorIdMap;
  }

  const ownersLower = Array.from(ownerUsernamesSet);

  // 1) 既存 creators を拾う
  const existingCreators = await sqlObserved(
    `SELECT id, lower(username) AS username_lower
     FROM creators
     WHERE workspace_id = $1 AND platform = $2 AND lower(username) = ANY($3)`,
    [wid, platform, ownersLower],
    "supplement_select_existing",
  );

  const existingSet = new Set();
  for (const row of existingCreators) {
    if (row.username_lower) {
      existingSet.add(String(row.username_lower));
      if (!creatorIdMap.has(row.username_lower)) {
        creatorIdMap.set(row.username_lower, row.id);
      }
    }
  }

  // 2) creatorsWithUrls が空でプロフィール情報が無い場合でも、run_posts 側の owner_username から
  //    creators を「最低限」作る（Creator一覧に出せるようにするため）
  const missingLower = ownersLower.filter((u) => !existingSet.has(u));

  // ✅ YouTube: platform_user_id=NULL の creators を新規作成すると「分裂」の原因になる。
  // Stage1 で channelId を必須にしているため、ここでの最低限INSERTはスキップする。
  if (platform === "youtube") {
    return creatorIdMap;
  }

  if (missingLower.length > 0) {
    const values = [];
    const params = [];
    let p = 1;

    for (const lower of missingLower) {
      const raw = ownerLowerToRaw.get(lower) || lower;
      values.push(`($${p++}, $${p++}, NULL, $${p++}, now(), now(), now())`);
      params.push(wid, platform, raw);
    }

    // NOTE: creators には (platform, lower(username)) の unique index があるので、ここは DO NOTHING で安全にする
    await sqlObserved(
      `INSERT INTO creators (workspace_id, platform, platform_user_id, username, last_fetched_at, created_at, updated_at)
       VALUES ${values.join(",")}
       ON CONFLICT (workspace_id, platform, lower(username)) WHERE platform_user_id IS NULL AND username IS NOT NULL DO NOTHING`,
      params,
      "supplement_insert_minimum_creators",
    );

    // 3) いま挿入した分も含めて ID を引き直して map を埋める
    const after = await sqlObserved(
      `SELECT id, lower(username) AS username_lower
       FROM creators
       WHERE workspace_id = $1 AND platform = $2 AND lower(username) = ANY($3)`,
      [wid, platform, missingLower],
      "supplement_select_after_insert",
    );

    for (const row of after) {
      if (row.username_lower && !creatorIdMap.has(row.username_lower)) {
        creatorIdMap.set(row.username_lower, row.id);
      }
    }
  }

  return creatorIdMap;
}
