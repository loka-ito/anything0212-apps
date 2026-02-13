// /apps/web/src/hooks/useBulkOperations.js
import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetchJson } from "@/utils/apiFetch";

function normalizeLabelsText(labelsText) {
  const parts = String(labelsText || "")
    .split(",")
    .map((s) => String(s || "").trim())
    .filter(Boolean);

  // dedupe (keep order)
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    if (seen.has(p)) continue;
    seen.add(p);
    out.push(p);
  }
  return out.slice(0, 50);
}

/**
 * useBulkOperations
 * - ブラウザ標準の confirm/prompt/alert は一切使わない
 * - UI側（page.jsx のモーダル）で確認/入力して、ここは「実行」だけ担当
 * - 成功時に必要な query を invalidate して、フィルター候補（labels）も即更新させる
 */
export function useBulkOperations({
  selectedSet,
  clearSelection,
  isOwnerLike,
}) {
  const queryClient = useQueryClient();

  const bulkMutation = useMutation({
    mutationFn: async ({ action, payload, creatorIds }) => {
      const override = Array.isArray(creatorIds) ? creatorIds : null;
      const idsToUse =
        override && override.length ? override : Array.from(selectedSet);

      if (!idsToUse.length) {
        throw new Error("対象のクリエイターが選択されていません。");
      }

      const json = await apiFetchJson("/api/creators/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          creatorIds: idsToUse,
          payload: payload || {},
        }),
      });

      return json.data;
    },
    onSuccess: async () => {
      // ✅ 一覧/UIに必要なもの + フィルター候補（labels）を必ず更新
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["creators"] }),
        queryClient.invalidateQueries({ queryKey: ["creator-thumbnails"] }),
        queryClient.invalidateQueries({ queryKey: ["creator-stats"] }),
        queryClient.invalidateQueries({ queryKey: ["creators-labels"] }), // ★ここが重要
      ]);
      clearSelection();
    },
  });

  // --- execute only (UI側で confirm / input を済ませてから呼ぶ) ---

  const executeBulkArchive = useCallback(async () => {
    if (!isOwnerLike) return;
    await bulkMutation.mutateAsync({ action: "archive", payload: {} });
  }, [bulkMutation, isOwnerLike]);

  const executeBulkRestore = useCallback(async () => {
    if (!isOwnerLike) return;
    await bulkMutation.mutateAsync({ action: "restore", payload: {} });
  }, [bulkMutation, isOwnerLike]);

  const executeBulkAddLabels = useCallback(
    async (labelsText) => {
      if (!isOwnerLike) return;

      const labels = normalizeLabelsText(labelsText);
      if (!labels.length) {
        throw new Error("付与するラベルを入力してください。");
      }

      await bulkMutation.mutateAsync({
        action: "addLabels",
        payload: { labels },
      });
    },
    [bulkMutation, isOwnerLike],
  );

  const executeBulkRemoveLabels = useCallback(
    async (labelsText) => {
      if (!isOwnerLike) return;

      const labels = normalizeLabelsText(labelsText);
      if (!labels.length) {
        throw new Error("削除するラベルを入力してください。");
      }

      await bulkMutation.mutateAsync({
        action: "removeLabels",
        payload: { labels },
      });
    },
    [bulkMutation, isOwnerLike],
  );

  return {
    bulkMutation,
    executeBulkArchive,
    executeBulkRestore,
    executeBulkAddLabels,
    executeBulkRemoveLabels,
  };
}
