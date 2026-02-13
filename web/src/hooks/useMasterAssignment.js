import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";

export function useMasterAssignment(selectedRunId, assignOpen) {
  const qc = useQueryClient();
  const workspaceId = getStoredWorkspaceId();

  const mastersQuery = useQuery({
    queryKey: ["creator-masters", workspaceId || "none", assignOpen],
    queryFn: async () => {
      const res = await apiFetch(`/api/creator-masters`);
      if (!res.ok)
        throw new Error(
          `マスター一覧取得に失敗: [${res.status}] ${res.statusText}`,
        );
      return res.json();
    },
    enabled: assignOpen,
  });

  const jobMastersQuery = useQuery({
    queryKey: ["job-masters", workspaceId || "none", selectedRunId, assignOpen],
    queryFn: async () => {
      if (!selectedRunId) return { masters: [] };
      const res = await apiFetch(`/api/jobs/${selectedRunId}/masters`);
      if (!res.ok)
        throw new Error(`紐付け取得に失敗: [${res.status}] ${res.statusText}`);
      return res.json();
    },
    enabled: assignOpen && !!selectedRunId,
  });

  const assignMutation = useMutation({
    mutationFn: async (masterIds) => {
      const res = await apiFetch(`/api/jobs/${selectedRunId}/masters`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ masterIds }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(
          e.error || `保存に失敗: [${res.status}] ${res.statusText}`,
        );
      }
      return res.json();
    },
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ["job-masters", selectedRunId] });
      qc.invalidateQueries({
        queryKey: ["job-masters-display", selectedRunId],
      });
      qc.invalidateQueries({ queryKey: ["creator-masters"] });
      if (Array.isArray(variables)) {
        for (const mid of variables) {
          if (mid != null) {
            qc.invalidateQueries({ queryKey: ["creator-master-members", mid] });
          }
        }
      }
    },
  });

  return {
    mastersQuery,
    jobMastersQuery,
    assignMutation,
  };
}
