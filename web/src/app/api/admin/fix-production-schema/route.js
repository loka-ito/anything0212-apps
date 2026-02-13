import sql from "@/app/api/utils/sql";
import { requireAdmin } from "@/app/api/utils/adminGuard";

function isProductionEnv() {
  const env = String(process.env.ENV || "").toLowerCase();
  const nodeEnv = String(process.env.NODE_ENV || "").toLowerCase();
  return env.includes("prod") || nodeEnv === "production";
}

// Admin endpoint to fix production schema
export async function POST(request) {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  // If you ever need to run this on production again, temporarily disable this guard.
  if (isProductionEnv()) {
    return Response.json(
      { success: false, error: { code: "NOT_FOUND", message: "Not found" } },
      { status: 404 },
    );
  }

  try {
    console.log("Starting production schema fix...");

    // Step 1: Ensure search_runs exists (run_posts depends on it)
    await sql`
      CREATE TABLE IF NOT EXISTS search_runs (
        id BIGSERIAL PRIMARY KEY,
        search_type TEXT NOT NULL,
        search_query TEXT NOT NULL,
        results JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
        creators JSONB DEFAULT '[]'::jsonb NOT NULL,
        status TEXT DEFAULT 'succeeded' NOT NULL,
        error_message TEXT,
        creator_id BIGINT,
        apify_run_id TEXT,
        job_payload JSONB,
        job_started_at TIMESTAMPTZ,
        job_completed_at TIMESTAMPTZ,
        job_updated_at TIMESTAMPTZ,
        source_id BIGINT,
        workspace_id BIGINT
      )
    `;

    console.log("search_runs table ensured");

    // Step 2: Create run_posts table
    await sql`
      CREATE TABLE IF NOT EXISTS run_posts (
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
        created_at TIMESTAMPTZ DEFAULT now(),
        workspace_id BIGINT
      )
    `;

    console.log("run_posts table created");

    // Step 3: Create indexes
    await sql.transaction([
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_run_id ON run_posts(run_id)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_date ON run_posts(post_date DESC)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_likes ON run_posts(likes_count DESC)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_play ON run_posts(play_count DESC)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_owner ON run_posts(owner_username)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_hashtags ON run_posts USING GIN(hashtags)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_workspace_id ON run_posts(workspace_id)`,
      sql`CREATE INDEX IF NOT EXISTS idx_run_posts_creator_id ON run_posts(creator_id)`,
    ]);

    console.log("Indexes created");

    // Step 4: Add additional columns (YouTube/X support)
    await sql.transaction([
      sql`ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS duration TEXT`,
      sql`ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS post_text TEXT`,
      sql`ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS channel_subscribers_count BIGINT`,
      sql`ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS retweet_count BIGINT`,
      sql`ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS quote_count BIGINT`,
      sql`ALTER TABLE run_posts ADD COLUMN IF NOT EXISTS post_lang TEXT`,
    ]);

    console.log("Additional columns added");

    // Step 5: Create unique constraint
    await sql`DROP INDEX IF EXISTS idx_run_posts_platform_post_id`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_run_posts_run_platform_post_id 
              ON run_posts(run_id, platform, post_id)`;

    console.log("Unique constraint created");

    // Step 6: Ensure content_sources table exists
    await sql`
      CREATE TABLE IF NOT EXISTS content_sources (
        content_id BIGINT NOT NULL,
        source_id BIGINT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now(),
        workspace_id BIGINT,
        PRIMARY KEY (content_id, source_id)
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS idx_content_sources_source_id ON content_sources(source_id)`;

    console.log("content_sources table ensured");

    return Response.json({
      success: true,
      message: "Production schema fixed successfully",
    });
  } catch (error) {
    console.error("Schema fix error:", error);
    return Response.json(
      {
        success: false,
        error: {
          code: "SCHEMA_FIX_FAILED",
          message: error?.message || "Schema fix failed",
        },
      },
      { status: 500 },
    );
  }
}
