import sql from "@/app/api/utils/sql";
import { requireAdmin } from "@/app/api/utils/adminGuard";

// POST /api/creators/archive-youtube-null
// Safety utility: archive all YouTube creators that have platform_user_id IS NULL.
// This prevents future "split" issues where NULL rows never conflict with (platform, platform_user_id).
export async function POST() {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  try {
    const rows = await sql(
      `UPDATE creators
       SET is_archived = TRUE,
           archived_at = COALESCE(archived_at, now()),
           updated_at = now()
       WHERE platform = 'youtube'
         AND platform_user_id IS NULL
         AND COALESCE(is_archived, FALSE) = FALSE
       RETURNING id, username`,
    );

    return Response.json({
      success: true,
      archivedCount: rows.length,
      archivedSample: (rows || []).slice(0, 20),
    });
  } catch (e) {
    console.error("POST /api/creators/archive-youtube-null failed", e);
    return Response.json(
      {
        success: false,
        error: {
          code: "ARCHIVE_YOUTUBE_NULL_FAILED",
          message: e?.message || String(e) || "Failed to archive",
        },
      },
      { status: 500 },
    );
  }
}
