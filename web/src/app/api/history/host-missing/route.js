import sql from "@/app/api/utils/sql";
import { upload } from "@/app/api/utils/upload";
import { requireAdmin } from "@/app/api/utils/adminGuard";

// POST: host and fill *_hosted_url for search_runs rows that are missing them
// Body: { runIds?: number[], limit?: number }
export async function POST(request) {
  try {
    const admin = await requireAdmin();
    if (!admin.ok) return admin.response;

    const body = await request.json().catch(() => ({}));
    const runIds = Array.isArray(body?.runIds) ? body.runIds : null;
    const limit = Math.min(Number(body?.limit || 50), 200);

    let rows;
    if (runIds && runIds.length > 0) {
      rows = await sql(
        `SELECT id, results, creators FROM search_runs WHERE id = ANY($1::bigint[]) ORDER BY id DESC`,
        [runIds],
      );
    } else {
      rows = await sql(
        `SELECT id, results, creators FROM search_runs ORDER BY created_at DESC LIMIT $1`,
        [limit],
      );
    }

    const updatedIds = [];
    for (const row of rows) {
      const results = Array.isArray(row.results) ? row.results : [];
      const creators = Array.isArray(row.creators) ? row.creators : [];

      const needUrls = new Set();
      const collect = (url) => {
        if (url && typeof url === "string" && url.startsWith("http")) {
          needUrls.add(url);
        }
      };

      // collect missing from results
      for (const r of results) {
        const thumb = r.thumbnail_hosted_url
          ? null
          : r.thumbnail_original_url || r.thumbnailUrl || null;
        const prof = r.profile_image_hosted_url
          ? null
          : r.profile_image_original_url || r.profileImageUrl || null;
        const disp = r.display_hosted_url
          ? null
          : r.display_original_url || r.displayUrl || null;
        if (thumb) collect(thumb);
        if (prof) collect(prof);
        if (disp) collect(disp);
      }

      // collect missing from creators
      for (const c of creators) {
        const icon = c.profile_image_hosted_url
          ? null
          : c.profile_image_original_url ||
            c.profilePicUrlHD ||
            c.profilePicUrl ||
            null;
        if (icon) collect(icon);
        const lp = Array.isArray(c.latestPosts) ? c.latestPosts : [];
        for (const p of lp) {
          const d = p.display_hosted_url
            ? null
            : p.display_original_url || p.displayUrl || null;
          if (d) collect(d);
        }
      }

      if (needUrls.size === 0) continue; // nothing to do

      // host in batches
      const all = Array.from(needUrls);
      const map = new Map();
      const BATCH = 30;
      for (let i = 0; i < all.length; i += BATCH) {
        const part = all.slice(i, i + BATCH);
        const settled = await Promise.allSettled(
          part.map(async (u) => {
            const { url } = await upload({ url: u });
            return { u, url: url || null };
          }),
        );
        for (const s of settled)
          if (s.status === "fulfilled") map.set(s.value.u, s.value.url);
      }

      // write back
      for (const r of results) {
        if (!r.thumbnail_original_url && r.thumbnailUrl)
          r.thumbnail_original_url = r.thumbnailUrl;
        if (!r.profile_image_original_url && r.profileImageUrl)
          r.profile_image_original_url = r.profileImageUrl;
        if (!r.display_original_url && r.displayUrl)
          r.display_original_url = r.displayUrl;
        if (!r.thumbnail_hosted_url && r.thumbnail_original_url)
          r.thumbnail_hosted_url =
            map.get(r.thumbnail_original_url) || r.thumbnail_hosted_url || null;
        if (!r.profile_image_hosted_url && r.profile_image_original_url)
          r.profile_image_hosted_url =
            map.get(r.profile_image_original_url) ||
            r.profile_image_hosted_url ||
            null;
        if (!r.display_hosted_url && r.display_original_url)
          r.display_hosted_url =
            map.get(r.display_original_url) || r.display_hosted_url || null;
        if (r.thumbnail_hosted_url) r.thumbnailUrl = r.thumbnail_hosted_url;
        if (r.profile_image_hosted_url)
          r.profileImageUrl = r.profile_image_hosted_url;
        if (r.display_hosted_url) r.displayUrl = r.display_hosted_url;
      }

      for (const c of creators) {
        if (
          !c.profile_image_original_url &&
          (c.profilePicUrlHD || c.profilePicUrl)
        )
          c.profile_image_original_url = c.profilePicUrlHD || c.profilePicUrl;
        if (!c.profile_image_hosted_url && c.profile_image_original_url) {
          c.profile_image_hosted_url =
            map.get(c.profile_image_original_url) ||
            c.profile_image_hosted_url ||
            null;
          if (c.profile_image_hosted_url) {
            if (c.profilePicUrlHD)
              c.profilePicUrlHD = c.profile_image_hosted_url;
            if (c.profilePicUrl && !c.profilePicUrlHD)
              c.profilePicUrl = c.profile_image_hosted_url;
          }
        }
        if (Array.isArray(c.latestPosts)) {
          c.latestPosts = c.latestPosts.map((p) => {
            if (!p.display_original_url && p.displayUrl)
              p.display_original_url = p.displayUrl;
            const hosted =
              p.display_hosted_url ||
              (p.display_original_url ? map.get(p.display_original_url) : null);
            return {
              ...p,
              display_hosted_url: hosted || null,
              displayUrl: hosted || p.displayUrl || null,
            };
          });
        }
      }

      const updated = await sql(
        `UPDATE search_runs SET results = $2, creators = $3 WHERE id = $1 RETURNING id`,
        [row.id, JSON.stringify(results), JSON.stringify(creators)],
      );
      if (updated.length > 0) updatedIds.push(updated[0].id);
    }

    return Response.json({ updatedIds });
  } catch (error) {
    console.error("history host-missing error:", error);
    return Response.json(
      { error: error.message || "ホスティングの一括実行に失敗しました" },
      { status: 500 },
    );
  }
}
