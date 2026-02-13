function toSafeText(value) {
  return String(value == null ? "" : value);
}

export function maskProviderNamesInText(value) {
  const text = toSafeText(value);
  return text.replace(/apify/gi, "外部取得サービス");
}

function toJapaneseHttpStatus(statusTextRaw) {
  const key = toSafeText(statusTextRaw)
    .trim()
    .toLowerCase();
  const map = {
    "bad request": "リクエストが不正です",
    unauthorized: "認証に失敗しました",
    forbidden: "権限がありません",
    "not found": "対象が見つかりません",
    conflict: "競合が発生しました",
    "too many requests": "リクエストが多すぎます",
    timeout: "タイムアウトしました",
    "gateway timeout": "タイムアウトしました",
    "bad gateway": "ゲートウェイエラーが発生しました",
    "internal server error": "サーバー内部でエラーが発生しました",
    "service unavailable": "サービスが一時的に利用できません",
  };
  return map[key] || null;
}

function replaceCommonEnglishPhrases(text) {
  let out = text;
  const replacements = [
    [/\bLogin required\b/gi, "ログインが必要です"],
    [/\bUnauthorized\b/gi, "認証に失敗しました"],
    [/\bForbidden\b/gi, "権限がありません"],
    [/\bNot Found\b/gi, "対象が見つかりません"],
    [/\bConflict\b/gi, "競合が発生しました"],
    [/\bBad Request\b/gi, "リクエストが不正です"],
    [/\bService Unavailable\b/gi, "サービスが一時的に利用できません"],
    [/\bInternal Server Error\b/gi, "サーバー内部でエラーが発生しました"],
    [/\bGateway Timeout\b/gi, "タイムアウトしました"],
    [/\bBad Gateway\b/gi, "ゲートウェイエラーが発生しました"],
    [/\bNetwork Error\b/gi, "ネットワークエラーが発生しました"],
    [/\bFailed to fetch\b/gi, "通信に失敗しました"],
    [/\bRequest failed\b/gi, "リクエストに失敗しました"],
    [/\bFailed to load run\b/gi, "実行履歴の取得に失敗しました"],
    [/\bRun not found\b/gi, "実行履歴が見つかりません"],
    [/\bInvalid runId\b/gi, "runId が不正です"],
    [/\bFailed to load\b/gi, "読み込みに失敗しました"],
    [/\bFailed to set platform\b/gi, "platform の更新に失敗しました"],
    [/\bInvalid signature\b/gi, "署名が不正です"],
    [/\bInvalid token\b/gi, "トークンが不正です"],
    [/\bUpload failed\b/gi, "アップロードに失敗しました"],
    [/\bTimeout\b/gi, "タイムアウトしました"],
    [/\bUnknown error\b/gi, "不明なエラーが発生しました"],
    [/\bworkspaceId is required\b/gi, "workspaceId が不足しています"],
    [/\brunId is required\b/gi, "runId が不足しています"],
    [/\bplatform is required\b/gi, "platform が不足しています"],
    [/\bcreatorId is required\b/gi, "creatorId が不足しています"],
    [/\busername is required\b/gi, "username が不足しています"],
    [/\binvalid workspaceId\b/gi, "workspaceId が不正です"],
    [/\binvalid runId\b/gi, "runId が不正です"],
    [/\bprocessing failed\b/gi, "処理に失敗しました"],
    [/\bdataset fetch failed\b/gi, "データ取得に失敗しました"],
    [/\bfinalize failed\b/gi, "最終処理に失敗しました"],
  ];

  for (const [pattern, ja] of replacements) {
    out = out.replace(pattern, ja);
  }
  return out;
}

export function localizeErrorMessageJa(value, options = {}) {
  const { fallbackGeneric = false } = options || {};

  const original = maskProviderNamesInText(value).trim();
  if (!original) return "";

  const phaseTokens = [];
  let text = original.replace(/\[phase=[^\]]+\]/gi, (m) => {
    const token = `__PHASE_TOKEN_${phaseTokens.length}__`;
    phaseTokens.push(m);
    return token;
  });

  const failedHttp = text.match(
    /^\s*Failed to [^:]+:\s*\[(\d{3})\]\s*([A-Za-z ]+)\s*(.*)$/i,
  );
  if (failedHttp) {
    const statusCode = failedHttp[1];
    const statusTextJa =
      toJapaneseHttpStatus(failedHttp[2]) || "リクエストに失敗しました";
    const tail = replaceCommonEnglishPhrases(toSafeText(failedHttp[3]).trim());
    text = tail
      ? `処理に失敗しました（${statusCode}: ${statusTextJa}）。${tail}`
      : `処理に失敗しました（${statusCode}: ${statusTextJa}）。`;
  }

  const statusPrefix = text.match(/^\s*(\d{3})\s*:\s*(.+)$/);
  if (statusPrefix) {
    const code = statusPrefix[1];
    const reason = replaceCommonEnglishPhrases(statusPrefix[2]).trim();
    text = `処理に失敗しました（${code}）。${reason}`;
  }

  text = replaceCommonEnglishPhrases(text);

  const hasJapanese = /[ぁ-んァ-ヶ一-龯]/.test(text);
  const hasEnglish = /[A-Za-z]/.test(text);

  if (fallbackGeneric && hasEnglish && !hasJapanese) {
    const statusCode = text.match(/\b([45]\d{2})\b/)?.[1] || null;
    if (phaseTokens.length > 0) {
      const phases = phaseTokens.join(" ");
      text = statusCode
        ? `${phases} 処理に失敗しました（${statusCode}）。しばらくしてから再度お試しください。`
        : `${phases} 処理に失敗しました。しばらくしてから再度お試しください。`;
    } else {
      text = statusCode
        ? `処理に失敗しました（${statusCode}）。しばらくしてから再度お試しください。`
        : "処理に失敗しました。しばらくしてから再度お試しください。";
    }
  }

  let restored = text;
  phaseTokens.forEach((phase, idx) => {
    restored = restored.replace(`__PHASE_TOKEN_${idx}__`, phase);
  });

  return restored;
}

export default localizeErrorMessageJa;
