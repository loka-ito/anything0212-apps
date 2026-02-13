// Apify helpers (chunked ingest)
// - Keep these helpers small and safe: no DB access, just HTTP calls.

function safeText(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function assertDatasetId(datasetId) {
  const id = safeText(datasetId).trim();
  if (!id) {
    throw new Error("apify: datasetId is required");
  }
  return id;
}

function buildDatasetItemsUrl(
  datasetId,
  token,
  { offset = 0, limit = 500 } = {},
) {
  const id = assertDatasetId(datasetId);
  const off = Math.max(0, Number(offset) || 0);
  const lim = Math.max(1, Number(limit) || 1);

  const url = new URL(`https://api.apify.com/v2/datasets/${id}/items`);
  url.searchParams.set("token", safeText(token));
  url.searchParams.set("offset", String(off));
  url.searchParams.set("limit", String(lim));

  // Keep items as-is (do not use clean=true; it can drop fields depending on actor)
  return url.toString();
}

function buildDatasetInfoUrl(datasetId, token) {
  const id = assertDatasetId(datasetId);
  const url = new URL(`https://api.apify.com/v2/datasets/${id}`);
  url.searchParams.set("token", safeText(token));
  return url.toString();
}

export async function fetchDatasetInfoV2(datasetId, { token }) {
  const url = buildDatasetInfoUrl(datasetId, token);
  const res = await fetch(url);
  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    throw new Error(
      `Apify dataset info fetch failed: [${res.status}] ${bodyText}`,
    );
  }

  const json = await res.json().catch(() => null);
  const itemCount = json?.data?.itemCount;
  const total = Number(itemCount);

  return {
    total: Number.isFinite(total) && total >= 0 ? total : null,
    raw: json?.data || null,
  };
}

// Fetch one page of dataset items using offset/limit.
// Returns { items, total } where total is Apify dataset itemCount when available.
export async function fetchDatasetItemsPageV2(
  datasetId,
  { offset = 0, limit = 500, token, includeTotal = true } = {},
) {
  const itemsUrl = buildDatasetItemsUrl(datasetId, token, { offset, limit });

  const tasks = [];
  tasks.push(
    fetch(itemsUrl).then(async (res) => {
      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        throw new Error(
          `Apify dataset items fetch failed: [${res.status}] ${bodyText}`,
        );
      }
      const items = await res.json().catch(() => null);
      return Array.isArray(items) ? items : [];
    }),
  );

  if (includeTotal) {
    tasks.push(
      fetchDatasetInfoV2(datasetId, { token }).then((info) => info.total),
    );
  }

  const results = await Promise.all(tasks);
  const items = results[0];
  const total = includeTotal ? results[1] : null;

  return {
    items,
    total: typeof total === "number" ? total : null,
    offset: Number(offset) || 0,
    limit: Number(limit) || 0,
  };
}
