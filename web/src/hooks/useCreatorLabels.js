import { useState, useCallback, useMemo, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetchJson } from "@/utils/apiFetch";
import { showAlertDialog } from "@/utils/showConfirmDialog";

function normalizeLabelArray(labels) {
  const arr = Array.isArray(labels) ? labels : [];
  const out = [];
  const seen = new Set();
  for (const x of arr) {
    const v = String(x || "").trim();
    if (!v) continue;
    if (seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out.slice(0, 200); // 念のため上限
}

export function useCreatorLabels(creatorId, initialLabels) {
  const queryClient = useQueryClient();

  const [localLabels, setLocalLabels] = useState(() =>
    normalizeLabelArray(initialLabels),
  );
  const [labelInput, setLabelInput] = useState("");

  // ✅ creatorId / initialLabels が変わったら同期（Drawer切り替え等で事故るのを防ぐ）
  useEffect(() => {
    setLocalLabels(normalizeLabelArray(initialLabels));
    setLabelInput("");
  }, [creatorId, initialLabels]);

  const labelsSorted = useMemo(() => {
    return (localLabels || [])
      .map((x) => String(x || "").trim())
      .filter(Boolean)
      .slice(0, 50)
      .sort((a, b) => a.localeCompare(b));
  }, [localLabels]);

  const invalidateAfterLabelChange = useCallback(async () => {
    // ✅ クリエイター一覧・詳細側
    await queryClient.invalidateQueries({ queryKey: ["creators"] });

    // ✅ リスト詳細ページ（list-creators）側も更新（今回の本丸）
    await queryClient.invalidateQueries({ queryKey: ["list-creators"] });

    // ✅ フィルター候補（/api/creators/labels）も更新
    await queryClient.invalidateQueries({
      queryKey: ["creators-labels"],
      exact: false,
    });
  }, [queryClient]);

  const addLabelsMutation = useMutation({
    mutationFn: async (labels) => {
      const json = await apiFetchJson("/api/creators/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creatorIds: [creatorId],
          action: "addLabels",
          payload: { labels },
        }),
      });
      return json.data;
    },
    onSuccess: async (_, labels) => {
      const normalized = normalizeLabelArray(labels);

      setLocalLabels((prev) => {
        const merged = new Set([...(prev || []), ...normalized]);
        return Array.from(merged);
      });

      await invalidateAfterLabelChange();
    },
    onError: (e) => {
      console.error(e);
      showAlertDialog({
        title: "ラベル付与エラー",
        message: e?.message || "ラベル付与に失敗しました",
      });
    },
  });

  const removeLabelsMutation = useMutation({
    mutationFn: async (labels) => {
      const json = await apiFetchJson("/api/creators/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creatorIds: [creatorId],
          action: "removeLabels",
          payload: { labels },
        }),
      });
      return json.data;
    },
    onSuccess: async (_, labels) => {
      const removeSet = new Set(normalizeLabelArray(labels));
      setLocalLabels((prev) => (prev || []).filter((x) => !removeSet.has(x)));

      await invalidateAfterLabelChange();
    },
    onError: (e) => {
      console.error(e);
      showAlertDialog({
        title: "ラベル削除エラー",
        message: e?.message || "ラベル削除に失敗しました",
      });
    },
  });

  const addLabel = useCallback(() => {
    const label = String(labelInput || "").trim();
    if (!label) return;
    setLabelInput("");
    addLabelsMutation.mutate([label]);
  }, [labelInput, addLabelsMutation]);

  const resetLabels = useCallback((labels) => {
    setLocalLabels(normalizeLabelArray(labels));
    setLabelInput("");
  }, []);

  return {
    localLabels,
    labelsSorted,
    labelInput,
    setLabelInput,
    addLabel,
    addLabelsMutation,
    removeLabelsMutation,
    resetLabels,
  };
}
