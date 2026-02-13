// apps/web/src/app/api/search-influencers/apify.js

function maskToken(url) {
  try {
    return String(url).replace(/token=[^&]+/g, "token=***");
  } catch {
    return String(url);
  }
}
function maskWebhookKey(url) {
  try {
    return String(url).replace(/([?&]key=)[^&]+/g, "$1***");
  } catch {
    return String(url);
  }
}

function safeIntEnv(name, fallback) {
  const raw = process.env[name];
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.floor(n);
}

// ✅ NEW: wait設定（止血）
// - APIFY_WAIT_MAX_ATTEMPTS 未設定: 600回 * 1秒 = 約10分
// - APIFY_WAIT_INTERVAL_MS 未設定: 1000ms
function getWaitConfig() {
  const maxAttempts = Math.max(1, safeIntEnv("APIFY_WAIT_MAX_ATTEMPTS", 600));
  const intervalMs = Math.max(200, safeIntEnv("APIFY_WAIT_INTERVAL_MS", 1000));
  return { maxAttempts, intervalMs };
}

function normalizeActorInput(actorId, input) {
  const normalizedActorId = String(actorId || "");
  const inputObj = input && typeof input === "object" ? input : {};
  let finalInput = inputObj;

  // YouTube: default sortingOrder
  if (
    normalizedActorId === "streamers~youtube-scraper" &&
    inputObj.sortingOrder == null
  ) {
    finalInput = { ...finalInput, sortingOrder: "date" };
  }

  // TikTok: force searchSorting=3 instead of actor default (0)
  // NOTE: 既存挙動を維持（cur が null/0 のとき "0" を入れる）
  if (normalizedActorId === "clockworks~tiktok-scraper") {
    const cur = finalInput?.searchSorting;
    if (cur == null || String(cur) === "0") {
      finalInput = { ...finalInput, searchSorting: "0" };
    }
  }

  return { normalizedActorId, finalInput };
}

// ----------------------
// Low-level helpers (旧ULKA webhook が import しているので export を維持する)
// ----------------------

export async function getActorRun(apifyRunId, apiToken) {
  const res = await fetch(
    `https://api.apify.com/v2/actor-runs/${apifyRunId}?token=${apiToken}`,
  );
  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    throw new Error(`ステータス確認に失敗しました ${bodyText}`);
  }
  const json = await res.json();
  return json?.data || null;
}

export async function getDatasetItems(datasetId, apiToken) {
  const res = await fetch(
    `https://api.apify.com/v2/datasets/${datasetId}/items?token=${apiToken}`,
  );
  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    throw new Error(`結果の取得に失敗しました ${bodyText}`);
  }
  return await res.json();
}

// ----------------------
// Sync (wait) helpers
// ----------------------

export async function runActorAndGetItems(actorId, input, apiToken) {
  const { normalizedActorId, finalInput } = normalizeActorInput(actorId, input);

  try {
    console.log("[apify] runActorAndGetItems payload", {
      actorId: normalizedActorId,
      input: finalInput,
    });
  } catch {}

  const runUrl = `https://api.apify.com/v2/acts/${actorId}/runs?token=${apiToken}`;
  const runResponse = await fetch(runUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(finalInput || {}),
  });

  if (!runResponse.ok) {
    const bodyText = await runResponse.text().catch(() => "");
    throw new Error(
      `Apify APIエラー(起動): [${runResponse.status}] ${runResponse.statusText} ${bodyText}`,
    );
  }

  const runData = await runResponse.json();
  const apifyRunId = runData?.data?.id;
  if (!apifyRunId) throw new Error("Apify Run ID を取得できませんでした");

  // ✅ NEW: Wait for finish（上限を環境変数で可変化）
  let status = "RUNNING";
  let attempts = 0;
  const { maxAttempts, intervalMs } = getWaitConfig();

  try {
    console.log("[apify] wait config", { apifyRunId, maxAttempts, intervalMs });
  } catch {}

  while (status === "RUNNING" && attempts < maxAttempts) {
    await new Promise((r) => setTimeout(r, intervalMs));
    const runInfo = await getActorRun(apifyRunId, apiToken);
    status = runInfo?.status;

    if (status === "FAILED" || status === "ABORTED" || status === "TIMED_OUT") {
      const msg = runInfo?.statusMessage || status;
      throw new Error(`Apify 実行が失敗しました: ${msg}`);
    }
    attempts++;
  }

  if (status !== "SUCCEEDED") {
    throw new Error(
      "データ取得がタイムアウトしました。後でもう一度お試しください。",
    );
  }

  const runInfo = await getActorRun(apifyRunId, apiToken);
  const datasetId = runInfo?.defaultDatasetId;
  if (!datasetId) throw new Error("Dataset ID を取得できませんでした");

  return await getDatasetItems(datasetId, apiToken);
}

export async function runActorAndGetItemsWithRunId(actorId, input, apiToken) {
  const { normalizedActorId, finalInput } = normalizeActorInput(actorId, input);

  try {
    console.log("[apify] runActorAndGetItemsWithRunId payload", {
      actorId: normalizedActorId,
      input: finalInput,
    });
  } catch {}

  const runUrl = `https://api.apify.com/v2/acts/${actorId}/runs?token=${apiToken}`;
  const runResponse = await fetch(runUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(finalInput || {}),
  });

  if (!runResponse.ok) {
    const bodyText = await runResponse.text().catch(() => "");
    throw new Error(
      `Apify APIエラー(起動): [${runResponse.status}] ${runResponse.statusText} ${bodyText}`,
    );
  }

  const runData = await runResponse.json();
  const apifyRunId = runData?.data?.id;
  if (!apifyRunId) throw new Error("Apify Run ID を取得できませんでした");

  // ✅ NEW: wait（上限を環境変数で可変化）
  let status = "RUNNING";
  let attempts = 0;
  const { maxAttempts, intervalMs } = getWaitConfig();

  try {
    console.log("[apify] wait config", { apifyRunId, maxAttempts, intervalMs });
  } catch {}

  while (status === "RUNNING" && attempts < maxAttempts) {
    await new Promise((r) => setTimeout(r, intervalMs));
    const runInfo = await getActorRun(apifyRunId, apiToken);
    status = runInfo?.status;
    if (status === "FAILED" || status === "ABORTED" || status === "TIMED_OUT") {
      const msg = runInfo?.statusMessage || status;
      throw new Error(`Apify 実行が失敗しました: ${msg}`);
    }
    attempts++;
  }
  if (status !== "SUCCEEDED") {
    throw new Error(
      "データ取得がタイムアウトしました。後でもう一度お試しください。",
    );
  }

  const runInfo = await getActorRun(apifyRunId, apiToken);
  const datasetId = runInfo?.defaultDatasetId;
  if (!datasetId) throw new Error("Dataset ID を取得できませんでした");

  const items = await getDatasetItems(datasetId, apiToken);
  return { apifyRunId, datasetId, items };
}

// ----------------------
// Async (job) helpers (v2_only)
// ----------------------

async function createRunScopedWebhooksV2({ apiToken, actorRunId, webhooks }) {
  const endpoint = `https://api.apify.com/v2/webhooks?token=${apiToken}`;
  const created = [];
  const errors = [];

  for (let i = 0; i < webhooks.length; i++) {
    const w = webhooks[i] || {};
    const body = {
      isEnabled: true,
      eventTypes: w.eventTypes,
      requestUrl: w.requestUrl,
      payloadTemplate: w.payloadTemplate,
      // Optional headers (e.g., webhook auth)
      ...(w.headersTemplate ? { headersTemplate: w.headersTemplate } : {}),
      condition: { actorRunId }, // ★run-scoped
    };

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        errors.push({ index: i, status: res.status, body: text });
        continue;
      }
      const json = await res.json().catch(() => null);
      created.push({ index: i, id: json?.data?.id || null });
    } catch (e) {
      errors.push({ index: i, error: e?.message || String(e) });
    }
  }

  return { created, errors };
}

export async function startActorRun(actorId, input, apiToken, options = {}) {
  // 1) run を開始
  const runUrl = `https://api.apify.com/v2/acts/${actorId}/runs?token=${apiToken}&waitForFinish=0`;

  const { normalizedActorId, finalInput } = normalizeActorInput(actorId, input);

  console.log("[apify] startActorRun(v2_only) runUrl", {
    runUrlMasked: maskToken(runUrl),
  });
  console.log("[apify] startActorRun(v2_only) payload", {
    actorId: normalizedActorId,
    input: finalInput,
  });

  const runRes = await fetch(runUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(finalInput || {}),
  });

  if (!runRes.ok) {
    const bodyText = await runRes.text().catch(() => "");
    throw new Error(
      `Apify APIエラー(起動): [${runRes.status}] ${runRes.statusText} ${bodyText}`,
    );
  }

  const runJson = await runRes.json();
  const apifyRunId = runJson?.data?.id;
  if (!apifyRunId) throw new Error("Apify Run ID を取得できませんでした");

  // 2) v2 で run-scoped webhook を作成
  const webhooks = Array.isArray(options?.webhooks) ? options.webhooks : null;

  if (webhooks && webhooks.length) {
    const webhookTargets = webhooks.map((w) => maskWebhookKey(w?.requestUrl));
    console.log("[apify] startActorRun(v2_only) webhooks", {
      apifyRunId,
      webhooksCount: webhooks.length,
      webhookTargets,
    });

    const { created, errors } = await createRunScopedWebhooksV2({
      apiToken,
      actorRunId: apifyRunId,
      webhooks,
    });

    console.log("[apify] v2_only webhooks result", {
      apifyRunId,
      createdCount: created.length,
      errorCount: errors.length,
    });
    if (errors.length) {
      console.log("[apify] v2_only webhooks errors", errors);
    }
  }

  console.log("[apify] startActorRun(v2_only) started", { runId: apifyRunId });
  return apifyRunId;
}
