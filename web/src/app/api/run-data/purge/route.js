import sql from "@/app/api/utils/sql";
import { requireAdmin } from "@/app/api/utils/adminGuard";

// POST /api/run-data/purge
// body: { what?: 'posts' | 'creators' | 'all' | 'history' | 'reset' }
// NOTE:
// - 'all'       => run_posts / run_creators を削除（従来動作を維持）
// - 'history'   => search_runs を削除（外部キーにより run_posts / run_creators も同時削除）
// - 'reset'     => search_runs を削除（= 履歴 + 投稿 + クリエイターが全消去）
export async function POST(request) {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  try {
    const body = await request.json().catch(() => ({}));
    const whatRaw = (body?.what || "all").toString();
    const what = whatRaw.toLowerCase();

    // Ensure normalized tables exist before operating (idempotent)
    const ensureRunTables = async () => {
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
          created_at TIMESTAMPTZ DEFAULT now()
        )`,
      ]);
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
      ]);
    };

    // Posts / Creators only (legacy behaviour)
    if (what === "posts" || what === "creators" || what === "all") {
      await ensureRunTables();
    }

    if (what === "posts" || what === "all") {
      await sql(`TRUNCATE TABLE run_posts RESTART IDENTITY CASCADE`);
    }

    if (what === "creators" || what === "all") {
      await sql(`TRUNCATE TABLE run_creators RESTART IDENTITY CASCADE`);
    }

    // Purge search history (will cascade to run_posts/run_creators)
    if (what === "history" || what === "reset") {
      // Ensure search_runs exists
      await sql.transaction([
        sql`CREATE TABLE IF NOT EXISTS search_runs (
          id BIGSERIAL PRIMARY KEY,
          search_type TEXT NOT NULL,
          search_query TEXT NOT NULL,
          results JSONB NOT NULL,
          created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
          creators JSONB DEFAULT '[]'::jsonb NOT NULL
        )`,
      ]);
      await sql(`DELETE FROM search_runs`);
    }

    return Response.json({ ok: true, purged: what });
  } catch (error) {
    console.error("Purge run data error:", error);
    return Response.json(
      { error: error.message || "データの削除に失敗しました" },
      { status: 500 },
    );
  }
}
