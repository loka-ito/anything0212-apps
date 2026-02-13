import { useMemo, useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetchJson } from "@/utils/apiFetch";
import { normalizeUsernameNoLower } from "@/utils/usernameNormalizers";

function labelForPlatform(platform) {
  const p = String(platform || "instagram").toLowerCase();
  if (p === "youtube") return "YouTube";
  if (p === "x") return "X";
  if (p === "tiktok") return "TikTok";
  return "Instagram";
}

export function useManualCreatorAdd({
  isOwnerLike,
  manualPlatform,
  manualUsername,
  manualUsernamesText,
  setManualBatchPending,
  setManualError,
  setManualResults,
  setManualAccepted,
  setPage,
  setSearchInput,
  setSearch,
  setHighlightedCreatorId,
  setArchiveFilter,
}) {
  const queryClient = useQueryClient();

  const parsedManualUsernames = useMemo(() => {
    const raw = String(manualUsernamesText || "");
    const lines = raw
      .split(/\r?\n/)
      .map((l) => normalizeUsernameNoLower(l))
      .map((l) => l.trim())
      .filter(Boolean);

    const seen = new Set();
    const unique = [];
    for (const u of lines) {
      const key = String(u).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(u);
    }
    return unique;
  }, [manualUsernamesText]);

  const manualAddMutation = useMutation({
    mutationFn: async ({ platform, inputs }) => {
      const json = await apiFetchJson("/api/creators/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, inputs }),
      });

      return json;
    },
    onSuccess: async (json) => {
      setManualError(null);

      // ✅ 決定仕様: 受付メッセージのみ（結果テーブルは出さない）
      setManualResults([]);
      setManualAccepted(true);

      // ✅ 一覧は「succeededのみ」フィルタされるので、invalidateしても仮データは出ない
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["creators"] }),
        queryClient.invalidateQueries({ queryKey: ["creator-thumbnails"] }),
        queryClient.invalidateQueries({ queryKey: ["creator-stats"] }),
        queryClient.invalidateQueries({ queryKey: ["creator-stats-single"] }),
        queryClient.invalidateQueries({ queryKey: ["creator-fetch-progress"] }),
      ]);
    },
    onError: (e) => {
      console.error(e);
      setManualAccepted(false);
      setManualError(e?.message || "追加に失敗しました");
    },
    onSettled: () => {
      setManualBatchPending(false);
    },
  });

  const submitManualAdd = useCallback(async () => {
    if (!isOwnerLike) return;

    const listFromTextarea = parsedManualUsernames;
    const fallbackSingle = normalizeUsernameNoLower(manualUsername).trim();
    const list = listFromTextarea.length
      ? listFromTextarea
      : fallbackSingle
        ? [fallbackSingle]
        : [];

    if (!list.length) {
      setManualError(
        `${labelForPlatform(manualPlatform)} の入力をしてください`,
      );
      return;
    }

    setManualBatchPending(true);
    setManualError(null);
    setManualAccepted(false);

    manualAddMutation.mutate({ platform: manualPlatform, inputs: list });
  }, [
    isOwnerLike,
    parsedManualUsernames,
    manualUsername,
    manualPlatform,
    manualAddMutation,
    setManualBatchPending,
    setManualError,
    setManualAccepted,
  ]);

  return {
    parsedManualUsernames,
    manualAddMutation,
    submitManualAdd,
  };
}
