// /apps/web/src/hooks/useCreatorNote.js
import { useState, useEffect, useCallback, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetchJson } from "@/utils/apiFetch";
import { showAlertDialog } from "@/utils/showConfirmDialog";

/**
 * Creator の「管理ノート（creators.note）」用 hook
 * - ローカル編集中はサーバー値で上書きしない
 * - debounce 自動保存（700ms）
 * - 保存成功時に「最後に同期できた内容」を内部 ref に保持（外には出さない）
 */
export function useCreatorNote(creatorId, isOwnerLike) {
  const queryClient = useQueryClient();

  const [localNote, setLocalNote] = useState("");
  const [noteDirty, setNoteDirty] = useState(false);

  // 内部用：最後に「サーバーに反映できた（正）」とみなすノート
  const lastSyncedNoteRef = useRef("");

  const noteMutation = useMutation({
    mutationFn: async (note) => {
      const json = await apiFetchJson(`/api/creators/${creatorId}/note`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      return json.data;
    },

    onSuccess: async (_data, note) => {
      // ここで「サーバーに入った値」を正として保持
      lastSyncedNoteRef.current = typeof note === "string" ? note : "";
      setNoteDirty(false);

      // 既存の設計に合わせて invalidate（狙い撃ちがあるなら将来置き換え推奨）
      await queryClient.invalidateQueries({ queryKey: ["creators"] });
      await queryClient.invalidateQueries({ queryKey: ["list-creators"] });
    },

    onError: (e) => {
      console.error(e);
      showAlertDialog({
        title: "ノート更新エラー",
        message: e?.message || "ノート更新に失敗しました",
      });
    },
  });

  // debounce save
  useEffect(() => {
    if (!isOwnerLike) return;
    if (!creatorId) return;
    if (!noteDirty) return;

    // すでに同期済みの内容と同じなら保存しない（無駄リクエスト防止）
    if (localNote === lastSyncedNoteRef.current) {
      setNoteDirty(false);
      return;
    }

    const id = window.setTimeout(() => {
      noteMutation.mutate(localNote);
    }, 700);

    return () => window.clearTimeout(id);
  }, [isOwnerLike, creatorId, noteDirty, localNote, noteMutation]);

  /**
   * サーバーから来た note をローカルに反映したいときに呼ぶ
   * （Creator を切り替えた時、初期化したい時など）
   */
  const resetNote = useCallback((note) => {
    const next = typeof note === "string" ? note : "";
    setLocalNote(next);
    lastSyncedNoteRef.current = next;
    setNoteDirty(false);
  }, []);

  /**
   * textarea 変更時に呼ぶ（編集中扱いにする）
   */
  const updateNote = useCallback((note) => {
    const next = typeof note === "string" ? note : "";
    setLocalNote(next);
    setNoteDirty(true);
  }, []);

  return {
    localNote,
    noteDirty,
    noteMutation,
    resetNote,
    updateNote,
  };
}
