import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";

export function useCreatorMasters() {
  const qc = useQueryClient();
  const workspaceId = getStoredWorkspaceId();

  const { data, isLoading, error } = useQuery({
    queryKey: ["creator-masters", workspaceId || "none"],
    queryFn: async () => {
      const res = await apiFetch(`/api/creator-masters`);
      if (!res.ok) {
        throw new Error(
          `マスター一覧の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      return res.json();
    },
  });

  const createMutation = useMutation({
    mutationFn: async ({ name, description }) => {
      const res = await apiFetch(`/api/creator-masters`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(
          e.error || `作成に失敗: [${res.status}] ${res.statusText}`,
        );
      }
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["creator-masters"] });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, name, description, isArchived }) => {
      const res = await apiFetch(`/api/creator-masters/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description, isArchived }),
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
      qc.invalidateQueries({ queryKey: ["creator-masters"] });
    },
  });

  return {
    masters: data?.masters || [],
    isLoading,
    error,
    createMutation,
    updateMutation,
  };
}
