import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";

export function useCreatorMasterMembers(masterId) {
  const qc = useQueryClient();
  const workspaceId = getStoredWorkspaceId();

  const { data, isLoading, error } = useQuery({
    queryKey: ["creator-master-members", workspaceId || "none", masterId],
    queryFn: async () => {
      if (!masterId) return { members: [] };
      const res = await apiFetch(`/api/creator-masters/${masterId}/members`);
      if (!res.ok) {
        throw new Error(
          `メンバー取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      return res.json();
    },
    enabled: !!masterId,
  });

  const updateStatus = useMutation({
    mutationFn: async ({ creatorId, status, note }) => {
      const res = await apiFetch(`/api/creator-masters/${masterId}/members`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creatorId, status, note }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(
          e.error || `更新に失敗: [${res.status}] ${res.statusText}`,
        );
      }
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["creator-master-members", workspaceId || "none", masterId],
      });
    },
  });

  return {
    members: data?.members || [],
    isLoading,
    error,
    updateStatus,
  };
}
