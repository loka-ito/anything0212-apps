import sql from "@/app/api/utils/sql";

export async function ensureNormalizedTables() {
  try {
    await sql.transaction([
      sql`CREATE TABLE IF NOT EXISTS run_posts (
         id BIGSERIAL PRIMARY KEY,
         run_id BIGINT NOT NULL REFERENCES search_runs(id) ON DELETE CASCADE,
         platform TEXT NOT NULL,
         post_id TEXT,
         owner_username TEXT,
         owner_full_name TEXT,
         post_caption TEXT,
         post_date TIMESTAMPTZ,
         likes_count BIGINT,
         comments_count BIGINT,
         play_count BIGINT,
         collect_count BIGINT,
         hashtags TEXT[],
         music_name TEXT,
         post_url TEXT,
         thumbnail_url TEXT,
         profile_image_url TEXT,
         is_sponsored BOOLEAN,
         location_name TEXT,
         creator_id BIGINT,
         deleted_at TIMESTAMPTZ,
         media_status TEXT DEFAULT 'kept',
         media_deleted_at TIMESTAMPTZ,
         media_bytes BIGINT,
         engagement_count BIGINT,
         engagement_rate NUMERIC(20,4),
         created_at TIMESTAMPTZ DEFAULT now()
       )`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_run_id ON run_posts(run_id)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_date ON run_posts(post_date DESC)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_likes ON run_posts(likes_count DESC)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_play ON run_posts(play_count DESC)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_owner ON run_posts(owner_username)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_hashtags ON run_posts USING GIN(hashtags)`,
    ]);

    // ✅ 互換性: 旧ユニークキー (platform, post_id) を確実に除去し、Run単位のユニークキーへ移行
    // ensureNormalizedTables は複数回呼ばれる想定なので、IF EXISTS/IF NOT EXISTS で冪等にする
    await sql(`DROP INDEX IF EXISTS idx_run_posts_platform_post_id`);
    await sql(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_run_posts_run_platform_post_id
       ON run_posts(run_id, platform, post_id)`,
    );

    // ✅ 既存DB互換: creator_id 列が無い場合に先に追加してから index を作る
    await sql(
      `ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS creator_id BIGINT`,
    );

    // --- NEW: YouTube 用の追加フィールド（後方互換のため nullable）
    await sql(`ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS duration TEXT`);
    await sql(`ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS post_text TEXT`);
    await sql(
      `ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS channel_subscribers_count BIGINT`,
    );

    // --- NEW: X 用の追加フィールド（後方互換のため nullable）
    await sql(
      `ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS retweet_count BIGINT`,
    );
    await sql(
      `ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS quote_count BIGINT`,
    );
    await sql(`ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS post_lang TEXT`);

    await sql(
      `CREATE INDEX IF NOT EXISTS idx_run_posts_creator_id ON run_posts(creator_id)`,
    );

    await sql.transaction([
      sql`CREATE TABLE IF NOT EXISTS run_creators (
         id BIGSERIAL PRIMARY KEY,
         run_id BIGINT NOT NULL REFERENCES search_runs(id) ON DELETE CASCADE,
         platform TEXT NOT NULL,
         username TEXT,
         full_name TEXT,
         biography TEXT,
         followers_count BIGINT,
         follows_count BIGINT,
         posts_count BIGINT,
         profile_image_url TEXT,
         external_url TEXT,
         latest_post_date TIMESTAMPTZ,
         latest_post_thumbnail_url TEXT,
         avg_likes NUMERIC(20,2),
         avg_comments NUMERIC(20,2),
         related_posts_count INTEGER,
         created_at TIMESTAMPTZ DEFAULT now()
       )`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_creators_run_id ON run_creators(run_id)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_creators_followers ON run_creators(followers_count DESC)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_creators_username ON run_creators(username)`,
    ]);

    // ✅ 既存DB互換: run_creators.creator_id が無い環境でも repair/再実行が壊れないようにする
    await sql(
      `ALTER TABLE run_creators ADD COLUMN IF NOT EXISTS creator_id BIGINT`,
    );
    await sql(
      `CREATE INDEX IF NOT EXISTS idx_run_creators_creator_id ON run_creators(creator_id)`,
    );
    // Partial unique index so legacy NULL rows are allowed but normal rows are idempotent
    await sql(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_run_creators_run_creator_unique
       ON run_creators(run_id, creator_id)
       WHERE creator_id IS NOT NULL`,
    );

    await sql.transaction([
      sql`CREATE TABLE IF NOT EXISTS content_sources (
         content_id BIGINT NOT NULL,
         source_id BIGINT NOT NULL,
         created_at TIMESTAMPTZ DEFAULT now(),
         PRIMARY KEY (content_id, source_id)
       )`,
      sql`CREATE INDEX IF NOT EXISTS idx_content_sources_source_id ON content_sources(source_id)`,
    ]);

    await sql.transaction([
      sql`CREATE TABLE IF NOT EXISTS latest12_posts (
         id BIGSERIAL PRIMARY KEY,
         creator_id BIGINT NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
         platform TEXT NOT NULL,
         platform_post_id TEXT NOT NULL,
         post_date TIMESTAMPTZ,
         likes_count BIGINT,
         comments_count BIGINT,
         play_count BIGINT,
         collect_count BIGINT,
         thumbnail_url TEXT,
         post_url TEXT,
         created_at TIMESTAMPTZ DEFAULT now()
       )`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_latest12_creator_post
           ON latest12_posts(creator_id, platform_post_id)`,
      sql`CREATE INDEX IF NOT EXISTS idx_latest12_creator
           ON latest12_posts(creator_id)`,
    ]);

    // 既存の後方互換のため残しておく（上で先に実行しているので実害なし）
    await sql(
      `ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS creator_id BIGINT`,
    );
  } catch (e) {
    console.error("Failed ensuring normalized tables", e);
    throw e;
  }
}
