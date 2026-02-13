import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";
import { toast } from "sonner";

function normalizeText(v) {
  return String(v || "").trim();
}

function buildInstagramProfileUrl(username) {
  const u = normalizeText(username).replace(/^@/, "");
  if (!u) return null;
  return `https://www.instagram.com/${u}/`;
}

export function SimilarAccountsTab({ creator, isOwnerLike }) {
  const queryClient = useQueryClient();
  const workspaceId = getStoredWorkspaceId();
  const [pendingUsername, setPendingUsername] = useState(null);

  const {
    data: relatedData,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["creator-related-profiles", workspaceId || "none", creator?.id],
    // ✅ Don't hardcode IG-only here; backend returns [] for unsupported platforms
    enabled: !!creator?.id,
    queryFn: async () => {
      const res = await apiFetch(
        `/api/creators/${creator.id}/related-profiles`,
      );
      if (!res.ok) {
        throw new Error(
          `類似アカウントの取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json();
      if (!json.success) {
        throw new Error(
          json.error?.message || "類似アカウントの取得に失敗しました",
        );
      }
      return json.data;
    },
  });

  const items = relatedData?.items || [];

  const registerMutation = useMutation({
    mutationFn: async ({ username }) => {
      const normalizedUsername = normalizeText(username).replace(/^@/, "");
      if (!normalizedUsername) {
        throw new Error("username が不正です");
      }

      const res = await apiFetch(`/api/creators/manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: "instagram",
          inputs: [normalizedUsername],
          deferQueue: false,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `登録に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      const runId =
        json?.runId || json?.data?.runId || json?.data?.run_id || null;
      return { runId };
    },
    onMutate: ({ username }) => {
      const normalizedUsername = normalizeText(username).replace(/^@/, "");
      setPendingUsername(normalizedUsername || null);
    },
    onSuccess: async (data) => {
      const runIdText = data?.runId ? `（runId: ${data.runId}）` : "";
      toast.success(`キューに追加しました${runIdText}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["creators"] }),
        queryClient.invalidateQueries({
          queryKey: ["creator-related-profiles"],
        }),
      ]);
      refetch();
    },
    onError: (e) => {
      console.error(e);
      toast.error(e?.message || "登録に失敗しました");
    },
    onSettled: () => {
      // ✅ Freeze再発防止: 成功/失敗どちらでもローカル状態は必ず解除
      setPendingUsername(null);
    },
  });

  const isRegistering = registerMutation.isPending;

  const normalizedItems = useMemo(() => {
    return (items || []).map((x) => {
      const username = normalizeText(x.username).replace(/^@/, "");
      const profileUrl = x.profileUrl || buildInstagramProfileUrl(username);
      return {
        ...x,
        username,
        profileUrl,
        displayName: normalizeText(x.displayName),
      };
    });
  }, [items]);

  if (isLoading) {
    return (
      <div className="text-sm text-[#6B7280]">
        類似アカウントを読み込み中...
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-sm text-red-600">
        {(error && error.message) || "類似アカウントの取得に失敗しました"}
      </div>
    );
  }

  if (!normalizedItems.length) {
    return (
      <div className="text-sm text-[#6B7280]">類似アカウントはありません。</div>
    );
  }

  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
      {normalizedItems.map((p) => {
        const buttonLabel = p.isRegistered ? "登録済み" : "クリエイターに登録";
        const canRegister = isOwnerLike && !p.isRegistered && !!p.username;

        const isThisPending =
          !!pendingUsername && pendingUsername === p.username;
        const isDisabled = !canRegister || isRegistering;
        const showBusyLabel = isRegistering && isThisPending;
        const finalButtonLabel = showBusyLabel ? "登録中..." : buttonLabel;

        const nameLine = p.displayName || p.username;
        const handleLine = p.username ? `@${p.username}` : "";

        return (
          <div
            key={`${p.platformUserId || p.username || p.profileUrl}`}
            className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-3 flex flex-col gap-2"
          >
            <div className="flex items-center gap-3">
              {p.iconUrl ? (
                <img
                  src={p.iconUrl}
                  alt={p.username}
                  className="w-10 h-10 rounded-full object-cover bg-white ring-1 ring-[#E5E5EA]"
                  loading="lazy"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-white ring-1 ring-[#E5E5EA]" />
              )}
              {/* Make sure long @handles never overflow: no wrap + ellipsis */}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-[#1C1C1E] truncate">
                  {nameLine}
                </div>
                {p.profileUrl ? (
                  <a
                    href={p.profileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block max-w-full text-xs text-[#007AFF] hover:underline truncate"
                  >
                    {handleLine}
                  </a>
                ) : (
                  <div className="block max-w-full text-xs text-[#6E6E73] truncate">
                    {handleLine}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={isDisabled}
              onClick={() => {
                if (!canRegister) return;
                registerMutation.mutate({ username: p.username });
              }}
              className={`mt-1 w-full px-3 py-2 rounded-lg text-xs border transition-colors ${
                p.isRegistered
                  ? "bg-[#F2F2F7] border-[#E5E5EA] text-[#6E6E73] cursor-not-allowed"
                  : canRegister
                    ? "bg-[#007AFF] border-[#007AFF] text-white hover:bg-[#0A84FF]"
                    : "bg-white/60 border-[#E5E5EA] text-[#A1A1A6] cursor-not-allowed"
              }`}
            >
              {finalButtonLabel}
            </button>
          </div>
        );
      })}
    </div>
  );
}
