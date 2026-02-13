import { downloadCsv } from "@/utils/downloadCsv";
import { showAlertDialog } from "@/utils/showConfirmDialog";
import {
  normalizeLabelsFromArray,
  normalizePositiveIntOrNull,
} from "@/utils/normalizeLabelsParam";

export async function handleCreatorsCsvExport({
  search,
  platformFilter,
  archiveFilter,
  sort,
  // ✅ NEW (optional)
  labels,
  listId,
  runId,
  numericRangeFilters,
}) {
  const normalizedLabels = normalizeLabelsFromArray(labels);
  const labelsKey = normalizedLabels.key;

  const normalizedListId = normalizePositiveIntOrNull(listId);
  const listIdKey = normalizedListId ? String(normalizedListId) : "";

  const normalizedRunId = normalizePositiveIntOrNull(runId);
  const runIdKey = normalizedRunId ? String(normalizedRunId) : "";

  const numericRanges =
    numericRangeFilters && typeof numericRangeFilters === "object"
      ? numericRangeFilters
      : {};

  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (platformFilter && platformFilter !== "all") {
    params.set("platform", platformFilter);
  }

  params.set("archived", String(archiveFilter || "active"));
  params.set(
    "include_archived",
    archiveFilter === "all" || archiveFilter === "archived" ? "true" : "false",
  );

  if (sort) {
    params.set("sort", sort);
  }

  // ✅ NEW: same filters as list view
  if (labelsKey) {
    params.set("labels", labelsKey);
  }
  if (listIdKey) {
    params.set("listId", listIdKey);
  }
  if (runIdKey) {
    params.set("runId", runIdKey);
  }
  Object.entries(numericRanges).forEach(([key, value]) => {
    const v = String(value || "").trim();
    if (!v) return;
    params.set(key, v);
  });

  const query = params.toString();
  const url = query ? `/api/creators/export?${query}` : "/api/creators/export";

  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const timestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
    now.getDate(),
  )}_${pad(now.getHours())}${pad(now.getMinutes())}`;

  const flags = [];
  if (platformFilter && platformFilter !== "all") {
    flags.push(`platform-${platformFilter}`);
  }
  if (archiveFilter && archiveFilter !== "active") {
    flags.push(`archived-${archiveFilter}`);
  }
  if (labelsKey) {
    flags.push("labels");
  }
  if (listIdKey) {
    flags.push(`list-${listIdKey}`);
  }
  if (runIdKey) {
    flags.push(`run-${runIdKey}`);
  }
  if (Object.keys(numericRanges).length > 0) {
    flags.push("range");
  }
  const suffix = flags.length ? `_${flags.join("_")}` : "";

  const filename = `ulka_creators_${timestamp}${suffix}.csv`;

  try {
    await downloadCsv(url, filename);
  } catch (e) {
    await showAlertDialog({
      title: "CSVエクスポートエラー",
      message: e?.message || "CSVのダウンロードに失敗しました",
    });
  }
}
