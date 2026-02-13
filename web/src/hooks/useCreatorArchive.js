import { useQueryClient } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
import { showAlertDialog, showConfirmDialog } from "@/utils/showConfirmDialog";

export function useCreatorArchive() {
  const queryClient = useQueryClient();

  const handleArchiveToggle = async (creator) => {
    if (!creator) return;
    const id = creator.id;
    const currentlyArchived = creator.isArchived;
    const endpoint = currentlyArchived ? "restore" : "archive";
    const confirmText = currentlyArchived
      ? "このクリエイターのアーカイブを解除しますか？"
      : "このクリエイターをアーカイブしますか？\n（一覧・検索からは非表示になりますが、関連投稿やListからは削除されません）";
    const ok = await showConfirmDialog({
      title: currentlyArchived ? "アーカイブ解除" : "アーカイブ",
      message: confirmText,
      confirmLabel: currentlyArchived ? "解除する" : "アーカイブする",
      danger: !currentlyArchived,
    });
    if (!ok) return;
    try {
      const res = await apiFetch(`/api/creators/${id}/${endpoint}`, {
        method: "PATCH",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `クリエイター更新に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      await queryClient.invalidateQueries({ queryKey: ["creators"] });
    } catch (e) {
      console.error(e);
      await showAlertDialog({
        title: "更新エラー",
        message: e.message || "クリエイターの更新に失敗しました",
      });
    }
  };

  return { handleArchiveToggle };
}
