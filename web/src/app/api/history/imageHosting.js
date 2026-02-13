import { upload } from "@/app/api/utils/upload";

/** HEIC判定（TikTokの `...q70.heic?...` みたいなパターンも拾う） */
function isHeicUrl(url) {
  if (!url || typeof url !== "string") return false;
  const u = url.toLowerCase();
  return u.includes(".heic") || u.includes(".heif");
}

/** 頭文字1文字（英数字の先頭） */
function getInitial1(name) {
  const s = (name ?? "").toString().trim();
  if (!s) return "?";
  // 記号や空白で分割しつつ、最初に見つかった英数字を返す
  for (const ch of s) {
    if (/[a-z0-9]/i.test(ch)) return ch.toUpperCase();
  }
  // 英数字が無ければ先頭文字
  return s.charAt(0).toUpperCase() || "?";
}

/** creatorsの「表示名」に使う候補をできるだけ拾う */
function getCreatorDisplayName(c) {
  // ULKA内で来そうな候補を広めに拾う（存在しないキーがあってもOK）
  return (
    c?.username ||
    c?.uniqueId ||
    c?.handle ||
    c?.accountName ||
    c?.name ||
    c?.displayName ||
    ""
  );
}

export function collectImageUrls(results, creators) {
  const uniqueUrls = new Set();

  const collect = (url) => {
    if (url && typeof url === "string" && url.startsWith("http")) {
      // ✅ HEICは収集しない（ホスティング対象から外す）
      if (isHeicUrl(url)) return;
      uniqueUrls.add(url);
    }
  };

  // Collect from posts (results)
  const resultsWithUrls = (results || []).map((r) => {
    const copy = { ...r };
    const thumb = r?.thumbnailUrl || null;
    const profile = r?.profileImageUrl || null;
    const display = r?.displayUrl || null;

    collect(thumb);
    collect(profile);
    collect(display);

    copy.thumbnail_original_url = thumb || null;
    // results側のprofileImageUrlがHEICの場合もあるので、同様にスキップ
    copy.profile_image_original_url =
      profile && !isHeicUrl(profile) ? profile : null;
    copy.display_original_url = display || null;

    return copy;
  });

  // Collect from creators
  const creatorsWithUrls = (creators || []).map((c) => {
    const copy = { ...c };

    const icon = c?.profilePicUrlHD || c?.profilePicUrl || null;
    const displayName = getCreatorDisplayName(c);

    // ✅ HEICならホスティングしない＆URLを使わない（null）
    if (icon && isHeicUrl(icon)) {
      copy.profile_image_original_url = null;
      // フロントが使えるように、頭文字1文字を付与
      copy.profileInitial = getInitial1(displayName);
      // ここではURLを保持しても期限切れがあるので、フェーズ1では使わない前提
      // （必要なら debug 用に残す: copy.profile_image_skipped_url = icon;）
    } else {
      collect(icon);
      copy.profile_image_original_url = icon || null;
      copy.profileInitial = getInitial1(displayName);
    }
    // ✅ NEW: Collect from related profiles (similar accounts)
    // API/DBの形が揺れても拾えるように、relatedProfiles と related_profiles 両方を見る
    const related = Array.isArray(c?.relatedProfiles)
      ? c.relatedProfiles
      : Array.isArray(c?.related_profiles)
        ? c.related_profiles
        : [];

    // copy側にも配列を持たせ直す（後段 applyHostedUrls で使えるように）
    copy.relatedProfiles = related.map((rp) => {
      const rpCopy = { ...rp };

      // アイコンURL候補をできるだけ拾う
      const rpIcon =
        rp?.profilePicUrlHD ||
        rp?.profile_pic_url_hd ||
        rp?.profilePicUrl ||
        rp?.profile_pic_url ||
        rp?.profilePictureUrl ||
        rp?.profile_picture_url ||
        rp?.iconUrl ||
        rp?.icon_url ||
        null;

      // HEICは収集しない（フェーズ1）
      if (rpIcon && !isHeicUrl(rpIcon)) {
        collect(rpIcon);
        rpCopy.profile_image_original_url = rpIcon;
      } else {
        rpCopy.profile_image_original_url = null;
      }

      // 類似アカウントにも頭文字を付与しておく（フロントのフォールバック用）
      const rpName =
        rp?.username ||
        rp?.uniqueId ||
        rp?.handle ||
        rp?.accountName ||
        rp?.name ||
        rp?.displayName ||
        rp?.title ||
        "";
      rpCopy.profileInitial = getInitial1(rpName);

      return rpCopy;
    });
    const lp = Array.isArray(c?.latestPosts) ? c.latestPosts : [];
    copy.latestPosts = lp.map((p) => {
      const d = p?.displayUrl || null;
      collect(d);
      return { ...p, display_original_url: d || null };
    });

    return copy;
  });

  return {
    resultsWithUrls,
    creatorsWithUrls,
    uniqueUrls: Array.from(uniqueUrls),
  };
}

export async function hostImages(urls) {
  const map = new Map();
  const BATCH = 30;

  const fetchAsBuffer = async (u) => {
    const res = await fetch(u, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        Referer: "https://www.instagram.com/",
      },
    });
    if (!res.ok) {
      throw new Error(`fetch image failed: [${res.status}] ${res.statusText}`);
    }

    const contentType = String(res.headers.get("content-type") || "");
    if (contentType && !contentType.startsWith("image/")) {
      throw new Error(`non-image content-type: ${contentType}`);
    }
    // ✅ 念のため content-type でHEIC/HEIFなら失敗扱いにする（フェーズ1）
    if (/image\/hei[cf]/i.test(contentType)) {
      throw new Error(`heic/heif is not supported in phase1: ${contentType}`);
    }

    const ab = await res.arrayBuffer();
    return Buffer.from(ab);
  };

  for (let i = 0; i < urls.length; i += BATCH) {
    const part = urls.slice(i, i + BATCH);

    const settled = await Promise.allSettled(
      part.map(async (u) => {
        // ✅ URL自体にHEICが含まれるならスキップ（フェーズ1）
        if (isHeicUrl(u)) return { u, url: null };

        // 1) fast path: let Anything host by URL
        try {
          const { url } = await upload({ url: u });
          if (url) return { u, url };
        } catch (e) {
          // fall through
        }

        // 2) fallback: fetch as buffer then upload
        try {
          const buffer = await fetchAsBuffer(u);
          const { url } = await upload({ buffer });
          return { u, url: url || null };
        } catch (e) {
          return { u, url: null };
        }
      }),
    );

    for (const s of settled) {
      if (s.status === "fulfilled") {
        map.set(s.value.u, s.value.url || null);
      }
    }
  }

  return map;
}

export function applyHostedUrls(
  resultsWithUrls,
  creatorsWithUrls,
  hostedUrlMap,
) {
  // Apply to results
  for (const r of resultsWithUrls) {
    const th = r.thumbnail_original_url || null;
    const ph = r.profile_image_original_url || null;
    const dh = r.display_original_url || null;

    r.thumbnail_hosted_url = th ? hostedUrlMap.get(th) || null : null;
    r.profile_image_hosted_url = ph ? hostedUrlMap.get(ph) || null : null;
    r.display_hosted_url = dh ? hostedUrlMap.get(dh) || null : null;

    if (r.thumbnail_hosted_url) r.thumbnailUrl = r.thumbnail_hosted_url;
    if (r.profile_image_hosted_url)
      r.profileImageUrl = r.profile_image_hosted_url;
    if (r.display_hosted_url) r.displayUrl = r.display_hosted_url;
  }

  // Apply to creators
  for (const c of creatorsWithUrls) {
    const ih = c.profile_image_original_url || null;
    // ✅ NEW: Apply to related profiles (similar accounts)
    const related = Array.isArray(c.relatedProfiles)
      ? c.relatedProfiles
      : Array.isArray(c.related_profiles)
        ? c.related_profiles
        : [];

    if (related.length) {
      const mapped = related.map((r) => {
        const orig = r.profile_image_original_url || null;
        const hosted = orig ? hostedUrlMap.get(orig) || null : null;

        const next = { ...r };

        if (hosted) {
          // UIがどのキーを見てもいいように全部上書き
          next.profilePicUrlHD = hosted;
          next.profilePicUrl = hosted;
          next.profile_pic_url_hd = hosted;
          next.profile_pic_url = hosted;
          next.profilePictureUrl = hosted;
          next.profile_picture_url = hosted;
          next.iconUrl = hosted;
          next.icon_url = hosted;
        } else {
          // HEIC or 取得失敗 → 画像は使わない（頭文字フォールバック）
          next.profilePicUrlHD = null;
          next.profilePicUrl = null;
          next.iconUrl = null;
        }

        // 念のため頭文字保証
        if (!next.profileInitial) {
          const name =
            r?.username ||
            r?.uniqueId ||
            r?.handle ||
            r?.accountName ||
            r?.name ||
            r?.displayName ||
            r?.title ||
            "";
          next.profileInitial = getInitial1(name);
        }

        return next;
      });

      // camel / snake 両対応で戻す
      c.relatedProfiles = mapped;
      c.related_profiles = mapped;
    }

    // ✅ HEICはここに来た時点で ih=null のはず（collectImageUrlsでスキップ済み）
    c.profile_image_hosted_url = ih ? hostedUrlMap.get(ih) || null : null;

    if (c.profile_image_hosted_url) {
      if (c.profilePicUrlHD) c.profilePicUrlHD = c.profile_image_hosted_url;
      if (c.profilePicUrl && !c.profilePicUrlHD)
        c.profilePicUrl = c.profile_image_hosted_url;
    } else {
      // ✅ hostedが無い（= HEICスキップ or 失敗）なら、アイコンURLは使わない
      //    フロント側が「画像なし＝頭文字」を出せるようにする
      c.profilePicUrlHD = null;
      c.profilePicUrl = null;
      // profileInitial は collectImageUrls で付与済み（念のため無ければ作る）
      if (!c.profileInitial) {
        c.profileInitial = getInitial1(getCreatorDisplayName(c));
      }
    }

    if (Array.isArray(c.latestPosts)) {
      c.latestPosts = c.latestPosts.map((p) => {
        const d = p.display_original_url || p.displayUrl || null;
        const hosted = d ? hostedUrlMap.get(d) || null : null;
        return {
          ...p,
          display_hosted_url: hosted,
          displayUrl: hosted || p.displayUrl || null,
        };
      });
    }
  }

  return { resultsWithUrls, creatorsWithUrls };
}
