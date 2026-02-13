import { useQuery } from "@tanstack/react-query";
import { apiFetchJson, getStoredWorkspaceId } from "@/utils/apiFetch";
import { showAlertDialog, showConfirmDialog } from "@/utils/showConfirmDialog";

export function useCreatorLists(creatorId, isOwnerLike) {
  const workspaceId = getStoredWorkspaceId();
  const {
    data: creatorListsData,
    isLoading: creatorListsLoading,
    error: creatorListsError,
    refetch: refetchCreatorLists,
  } = useQuery({
    queryKey: ["creator-lists", workspaceId || "none", creatorId],
    enabled: !!creatorId,
    queryFn: async () => {
      if (!creatorId) return { items: [] };
      // ✅ Use apiFetchJson for automatic error handling
      const json = await apiFetchJson(`/api/creators/${creatorId}/lists`);
      return json.data;
    },
  });

  const {
    data: allListsData,
    isLoading: allListsLoading,
    error: allListsError,
    refetch: refetchAllLists,
  } = useQuery({
    queryKey: ["lists-all", workspaceId || "none"],
    enabled: !!creatorId && isOwnerLike,
    queryFn: async () => {
      // ✅ Use apiFetchJson for automatic error handling
      const json = await apiFetchJson(
        `/api/lists?page=1&pageSize=200&sort=updated_desc`,
      );
      return json.data;
    },
  });

  const creatorLists = creatorListsData?.items || [];
  const allLists = allListsData?.items || [];
  const availableLists = allLists.filter(
    (l) => !creatorLists.some((cl) => cl.listId === l.id),
  );

  const handleAddToList = async (listId) => {
    if (!creatorId || !listId || !isOwnerLike) return;
    try {
      // ✅ Use apiFetchJson for automatic error handling
      await apiFetchJson(`/api/lists/${listId}/creators`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", creatorIds: [creatorId] }),
      });
      await Promise.all([refetchCreatorLists(), refetchAllLists()]);
    } catch (e) {
      console.error(e);
      // ✅ e.message is always a string
      await showAlertDialog({
        title: "リスト追加エラー",
        message: e.message || "リスト追加に失敗しました",
      });
    }
  };

  const handleRemoveFromList = async (listId) => {
    if (!creatorId || !listId || !isOwnerLike) return;
    const ok = await showConfirmDialog({
      title: "リストから削除",
      message: "このリストからクリエイターを削除しますか？",
      confirmLabel: "削除する",
      danger: true,
    });
    if (!ok) return;
    try {
      // ✅ Use apiFetchJson for automatic error handling
      await apiFetchJson(`/api/lists/${listId}/creators`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove", creatorIds: [creatorId] }),
      });
      await Promise.all([refetchCreatorLists(), refetchAllLists()]);
    } catch (e) {
      console.error(e);
      // ✅ e.message is always a string
      await showAlertDialog({
        title: "リスト削除エラー",
        message: e.message || "リストからの削除に失敗しました",
      });
    }
  };

  const handleUpdateStatus = async (listId, status) => {
    if (!creatorId || !listId || !isOwnerLike) return;
    try {
      // ✅ Use apiFetchJson for automatic error handling
      await apiFetchJson(`/api/lists/${listId}/creators/${creatorId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      await refetchCreatorLists();
    } catch (e) {
      console.error(e);
      // ✅ e.message is always a string
      await showAlertDialog({
        title: "ステータス更新エラー",
        message: e.message || "ステータス更新に失敗しました",
      });
    }
  };

  return {
    creatorLists,
    allLists,
    availableLists,
    isLoading: creatorListsLoading || allListsLoading,
    error: creatorListsError || allListsError,
    handleAddToList,
    handleRemoveFromList,
    handleUpdateStatus,
  };
}
