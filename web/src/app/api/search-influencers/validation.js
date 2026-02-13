export function validateSearchRequest(body) {
  const { platform = "instagram", type, query, resultsLimit } = body;

  if (!type || typeof query === "undefined" || query === null) {
    return {
      valid: false,
      error: "検索タイプとクエリが必要です",
      status: 400,
    };
  }

  // platform/type ごとの必須入力を厳密化（'@' だけ、'#' だけ を弾く）
  const p = String(platform || "instagram")
    .toLowerCase()
    .trim();
  const t = String(type || "")
    .toLowerCase()
    .trim();
  const rawQuery = String(query || "");

  if (!["instagram", "tiktok", "youtube", "x"].includes(p)) {
    return {
      valid: false,
      error: "無効なプラットフォームです",
      status: 400,
    };
  }

  if (p === "instagram" && t === "account") {
    const username = rawQuery.replace(/^@/, "").trim();
    if (!username) {
      return {
        valid: false,
        error: "ユーザー名を入力してください",
        status: 400,
      };
    }
  }

  if (p === "instagram" && t === "hashtag") {
    const tag = rawQuery.replace(/^#/, "").trim();
    if (!tag) {
      return {
        valid: false,
        error: "ハッシュタグを入力してください",
        status: 400,
      };
    }
  }

  // NOTE: Instagram keyword search is not supported in the UI anymore

  if ((p === "tiktok" || p === "x" || p === "youtube") && !rawQuery.trim()) {
    return {
      valid: false,
      error: "検索キーワードを入力してください",
      status: 400,
    };
  }

  if (p === "tiktok" && t === "hashtag") {
    const tag = rawQuery.replace(/^#/, "").trim();
    if (!tag) {
      return {
        valid: false,
        error: "ハッシュタグを入力してください",
        status: 400,
      };
    }
  }

  if (p === "x" && t === "hashtag") {
    const tag = rawQuery.replace(/^#/, "").trim();
    if (!tag) {
      return {
        valid: false,
        error: "ハッシュタグを入力してください",
        status: 400,
      };
    }
  }

  const limitNum = Number(resultsLimit);
  if (
    !Number.isFinite(limitNum) ||
    limitNum < 1 ||
    !Number.isInteger(limitNum)
  ) {
    return {
      valid: false,
      error: "取得件数は1以上の整数で指定してください",
      status: 400,
    };
  }

  if (!t) {
    return {
      valid: false,
      error: "無効な検索タイプです",
      status: 400,
    };
  }

  if (p === "youtube" && t !== "keyword") {
    return {
      valid: false,
      error: "YouTubeはキーワード検索のみ対応しています",
      status: 400,
    };
  }

  // Validate type for Instagram
  if (p === "instagram" && t !== "account" && t !== "hashtag") {
    return {
      valid: false,
      error: "無効な検索タイプです",
      status: 400,
    };
  }

  // Validate type for TikTok
  if (p === "tiktok" && t !== "keyword" && t !== "hashtag") {
    return {
      valid: false,
      error: "無効な検索タイプです",
      status: 400,
    };
  }

  if (p === "x" && t !== "keyword" && t !== "hashtag") {
    return {
      valid: false,
      error: "無効な検索タイプです",
      status: 400,
    };
  }

  return { valid: true, limitNum, platformKey: p, typeKey: t };
}

export function validateApifyToken() {
  const APIFY_API_TOKEN = process.env.APIFY_API_TOKEN;

  if (!APIFY_API_TOKEN) {
    return {
      valid: false,
      error: "Apify APIトークンが設定されていません",
      status: 400, // クライアントエラー扱い（設定不足）に寄せる
    };
  }

  return { valid: true, token: APIFY_API_TOKEN };
}
