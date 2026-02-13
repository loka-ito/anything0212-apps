export function normalizeLabelsFromCsvParam(raw) {
  const parts = String(raw || "")
    .split(",")
    .map((s) => String(s || "").trim())
    .filter(Boolean);

  const seen = new Set();
  const labels = [];
  for (const p of parts) {
    if (seen.has(p)) continue;
    seen.add(p);
    labels.push(p);
  }

  return {
    labels,
    key: labels.join(","),
  };
}

export function normalizeLabelsFromArray(raw) {
  const arr = Array.isArray(raw) ? raw : [];
  const parts = arr.map((s) => String(s || "").trim()).filter(Boolean);

  const seen = new Set();
  const labels = [];
  for (const p of parts) {
    if (seen.has(p)) continue;
    seen.add(p);
    labels.push(p);
  }

  return {
    labels,
    key: labels.join(","),
  };
}

export function normalizePositiveIntOrNull(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const i = Math.trunc(n);
  if (i <= 0) return null;
  return i;
}
