import { hostImages } from "@/app/api/history/imageHosting";
import { pushDebug } from "./debugCollector";
import { normalizeUsername } from "./validation";

export async function hostAndSanitizeInstagramProfile(profile) {
  const base = profile && typeof profile === "object" ? profile : null;
  if (!base) return null;

  const uniqueUrls = new Set();
  const collect = (u) => {
    if (u && typeof u === "string" && u.startsWith("http")) uniqueUrls.add(u);
  };

  collect(base.profilePicUrlHD);
  collect(base.profilePicUrl);
  // ✅ Some Apify payloads use snake_case for profile pic
  collect(base.profile_pic_url);

  const lp = Array.isArray(base.latestPosts) ? base.latestPosts : [];
  for (const p of lp) {
    collect(p?.displayUrl);
    collect(p?.thumbnailUrl);
    if (Array.isArray(p?.imageUrls) && p.imageUrls[0]) {
      collect(p.imageUrls[0]);
    }
  }

  // ✅ host relatedProfiles icons too (never persist IG CDN raw URLs)
  const rp = Array.isArray(base.relatedProfiles) ? base.relatedProfiles : [];
  for (const related of rp) {
    collect(related?.profilePicUrlHD);
    collect(related?.profilePicUrl);
    // ✅ Apify often uses profile_pic_url
    collect(related?.profile_pic_url);
    collect(related?.profile_picture_url);
    collect(related?.profilePictureUrl);
    collect(related?.iconUrl);
    collect(related?.avatarUrl);
    collect(related?.imageUrl);
    collect(related?.pictureUrl);
    collect(related?.profile_image_url);
    collect(related?.profileImageUrl);
  }

  const urlList = Array.from(uniqueUrls);

  // ✅ DEBUG: collect後、hostImages前
  pushDebug({
    type: "hostAndSanitizeInstagramProfile.relatedProfilesSample",
    username: normalizeUsername(
      base.username || base.userName || base.profileName,
    ),
    rpLen: rp.length,
    rp0Keys: rp[0] ? Object.keys(rp[0]) : null,
    rp0ProfilePic: rp[0]?.profile_pic_url || rp[0]?.profilePicUrl || null,
    urlListCount: urlList.length,
  });

  const hostedUrlMap = urlList.length ? await hostImages(urlList) : new Map();

  // ✅ DEBUG: hostImages後（hostedUrlMap作成直後）
  const sampleUrl = rp[0]?.profile_pic_url || rp[0]?.profilePicUrl || null;
  pushDebug({
    type: "hostAndSanitizeInstagramProfile.hostingResultSample",
    username: normalizeUsername(
      base.username || base.userName || base.profileName,
    ),
    sampleUrl,
    hasSample: sampleUrl ? hostedUrlMap.has(sampleUrl) : false,
    hostedSample: sampleUrl ? hostedUrlMap.get(sampleUrl) : null,
  });

  // IMPORTANT: Never persist Instagram CDN raw URLs.
  // If we couldn't host an image, store NULL instead of the original URL.
  const hostedProfileImageUrl =
    (base.profilePicUrlHD ? hostedUrlMap.get(base.profilePicUrlHD) : null) ||
    (base.profilePicUrl ? hostedUrlMap.get(base.profilePicUrl) : null) ||
    (base.profile_pic_url ? hostedUrlMap.get(base.profile_pic_url) : null) ||
    null;

  const hostedLatestPosts = lp.map((p) => {
    const d = p?.displayUrl || null;
    const t = p?.thumbnailUrl || null;
    const i0 = Array.isArray(p?.imageUrls) ? p.imageUrls[0] : null;
    const hosted =
      (d ? hostedUrlMap.get(d) : null) ||
      (t ? hostedUrlMap.get(t) : null) ||
      (i0 ? hostedUrlMap.get(i0) : null) ||
      null;
    return {
      ...p,
      display_hosted_url: hosted,
      displayUrl: hosted,
      thumbnailUrl: hosted,
      imageUrls: hosted ? [hosted] : [],
    };
  });

  const hostedRelatedProfiles = rp.map((related) => {
    const cands = [
      related?.profilePicUrlHD,
      related?.profilePicUrl,
      related?.profile_pic_url,
      related?.profile_picture_url,
      related?.profilePictureUrl,
      related?.iconUrl,
      related?.avatarUrl,
      related?.imageUrl,
      related?.pictureUrl,
      related?.profile_image_url,
      related?.profileImageUrl,
    ].filter(Boolean);

    let hostedIcon = null;
    for (const cand of cands) {
      const maybe = hostedUrlMap.get(cand);
      if (maybe) {
        hostedIcon = maybe;
        break;
      }
    }

    // Safety: overwrite common icon keys to hostedIcon (or null) so raw URLs aren't persisted
    return {
      ...related,
      profilePicUrlHD: hostedIcon,
      profilePicUrl: hostedIcon,
      profile_pic_url: hostedIcon,
      profile_picture_url: hostedIcon,
      profilePictureUrl: hostedIcon,
      iconUrl: hostedIcon,
      avatarUrl: hostedIcon,
      imageUrl: hostedIcon,
      pictureUrl: hostedIcon,
      profile_image_url: hostedIcon,
      profileImageUrl: hostedIcon,
    };
  });

  return {
    ...base,
    profilePicUrlHD: hostedProfileImageUrl,
    profilePicUrl: hostedProfileImageUrl,
    profile_pic_url: hostedProfileImageUrl,
    latestPosts: hostedLatestPosts,
    relatedProfiles: hostedRelatedProfiles,
  };
}
