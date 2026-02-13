import { useState } from "react";
import apiFetch from "@/utils/apiFetch";
import { showConfirmDialog } from "@/utils/showConfirmDialog";

export function usePostActions(refetch) {
  const [actionError, setActionError] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const handleTombstone = async (selectedPost, setSelectedPost) => {
    if (!selectedPost) return;
    setActionError(null);
    const ok = await showConfirmDialog({
      title: "投稿削除",
      message: "この投稿を削除（墓石）しますか？",
      confirmLabel: "削除する",
      danger: true,
    });
    if (!ok) return;
    try {
      setActionLoading(true);
      const res = await apiFetch(`/api/contents/${selectedPost.id}/tombstone`, {
        method: "PATCH",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `削除に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      setSelectedPost(null);
      await refetch();
    } catch (err) {
      console.error(err);
      setActionError(err.message || "削除に失敗しました");
    } finally {
      setActionLoading(false);
    }
  };

  const handleMediaDelete = async (selectedPost, setSelectedPost) => {
    if (!selectedPost) return;
    setActionError(null);
    const ok = await showConfirmDialog({
      title: "メディア削除",
      message: "この投稿の画像/動画のみ削除しますか？",
      confirmLabel: "削除する",
      danger: true,
    });
    if (!ok) return;
    try {
      setActionLoading(true);
      const res = await apiFetch(
        `/api/contents/${selectedPost.id}/media-delete`,
        { method: "PATCH" },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `メディア削除に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      await refetch();
      setSelectedPost((prev) =>
        prev ? { ...prev, mediaStatus: "deleted" } : prev,
      );
    } catch (err) {
      console.error(err);
      setActionError(err.message || "メディア削除に失敗しました");
    } finally {
      setActionLoading(false);
    }
  };

  return {
    actionError,
    actionLoading,
    handleTombstone,
    handleMediaDelete,
  };
}
