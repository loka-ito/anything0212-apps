import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetchJson } from "@/utils/apiFetch";
import { showAlertDialog } from "@/utils/showConfirmDialog";

export function useCreatorArchiveToggle(creatorId) {
  const queryClient = useQueryClient();
  const [isArchived, setIsArchived] = useState(false);
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);

  const archiveMutation = useMutation({
    mutationFn: async ({ nextArchived }) => {
      const endpoint = nextArchived ? "archive" : "restore";
      // ✅ Use apiFetchJson for automatic error handling
      const json = await apiFetchJson(
        `/api/creators/${creatorId}/${endpoint}`,
        {
          method: "PATCH",
        },
      );
      return json.data;
    },
    onSuccess: async (_, vars) => {
      setIsArchived(!!vars.nextArchived);
      await queryClient.invalidateQueries({ queryKey: ["creators"] });
    },
    onError: (e) => {
      console.error(e);
      // ✅ e.message is always a string (apiFetchJson guarantees this)
      showAlertDialog({
        title: "更新エラー",
        message: e?.message || "更新に失敗しました",
      });
    },
  });

  const resetArchiveState = (archived) => {
    setIsArchived(!!archived);
  };

  return {
    isArchived,
    showArchiveConfirm,
    setShowArchiveConfirm,
    archiveMutation,
    resetArchiveState,
  };
}
