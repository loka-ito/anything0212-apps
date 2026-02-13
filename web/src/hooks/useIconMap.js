import { useMemo } from "react";

export function useIconMap(creatorsProfiles, results) {
  return useMemo(() => {
    const map = new Map();

    for (const p of creatorsProfiles || []) {
      const uname = (p.username || p.userName || "").toLowerCase();
      if (!uname) continue;
      const hosted = p.profile_image_hosted_url || null;
      const original = p.profilePicUrlHD || p.profilePicUrl || null;
      if (hosted) map.set(uname, hosted);
      else if (original) map.set(uname, original);
    }

    for (const r of results || []) {
      const uname = (r.ownerUsername || "").toLowerCase();
      if (!uname) continue;
      if (map.has(uname)) continue;
      const hosted = r.profile_image_hosted_url || null;
      const original = r.profileImageUrl || null;
      if (hosted) map.set(uname, hosted);
      else if (original) map.set(uname, original);
    }

    const out = {};
    for (const [k, v] of map.entries()) out[k] = v;
    return out;
  }, [creatorsProfiles, results]);
}
