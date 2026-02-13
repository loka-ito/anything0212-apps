"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import apiFetch, {
  getStoredWorkspaceId,
  setStoredWorkspaceId,
} from "@/utils/apiFetch";
import { showPromptDialog } from "@/utils/showConfirmDialog";

async function fetchWorkspaces() {
  const res = await apiFetch("/api/workspaces");

  // ✅ Contract: unauthenticated must be 401
  // NOTE: 503 is NOT "unauthenticated" in Build; it's "session endpoint unreachable".
  if (res.status === 401 && typeof window !== "undefined") {
    const cb = `${window.location.pathname}${window.location.search || ""}`;
    window.location.href = `/account/signin?callbackUrl=${encodeURIComponent(cb)}`;
    const err = new Error("ログインが必要です");
    err.status = 401;
    throw err;
  }

  // ✅ 503: show a clear error and stop (no auto redirect)
  if (res.status === 503) {
    const json = await res.json().catch(() => null);
    const msg =
      json?.error?.message ||
      "認証セッションを取得できませんでした（Build環境の制約の可能性があります）";

    const err = new Error(msg);
    err.status = 503;
    err.code = json?.error?.code || "AUTH_SESSION_UNAVAILABLE";
    err.extra = json?.error?.extra || null;
    throw err;
  }

  if (!res.ok) {
    const err = new Error(
      `workspace一覧の取得に失敗しました: [${res.status}] ${res.statusText}`,
    );
    err.status = res.status;
    throw err;
  }

  const json = await res.json().catch(() => null);
  if (!json?.success) {
    const err = new Error(
      json?.error?.message || "workspace一覧の取得に失敗しました",
    );
    err.status = res.status;
    err.code = json?.error?.code || null;
    err.extra = json?.error?.extra || null;
    throw err;
  }

  return json.data;
}

async function createWorkspace(name) {
  const res = await apiFetch("/api/workspaces", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(
      json?.error?.message ||
        `workspaceの作成に失敗しました: [${res.status}] ${res.statusText}`,
    );
  }

  return json.data;
}

async function createBillingCheckout() {
  const res = await apiFetch("/api/billing/checkout", {
    method: "POST",
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(
      json?.error?.message ||
        `Checkoutの作成に失敗しました: [${res.status}] ${res.statusText}`,
    );
  }

  return json;
}

export default function WorkspaceSwitcher({ collapsed = false }) {
  const queryClient = useQueryClient();
  const desiredWorkspaceId = getStoredWorkspaceId();

  const {
    data,
    isLoading,
    error: queryError,
  } = useQuery({
    queryKey: ["workspaces", desiredWorkspaceId || "none"],
    queryFn: fetchWorkspaces,
    // ✅ Stop infinite retry loops in Build when auth/session is unavailable.
    retry: (failureCount, error) => {
      const status = error?.status;
      if (status === 401 || status === 503) {
        return false;
      }
      return failureCount < 2;
    },
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 10000),
    refetchOnWindowFocus: false,
  });

  const createMutation = useMutation({
    mutationFn: createWorkspace,
    onSuccess: async (data) => {
      const newWorkspaceId = data?.workspace?.id;
      if (newWorkspaceId) {
        setStoredWorkspaceId(newWorkspaceId);
      }
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      if (typeof window !== "undefined") {
        window.location.reload();
      }
    },
  });

  const upgradeMutation = useMutation({
    mutationFn: createBillingCheckout,
    onSuccess: (data) => {
      const url = data?.url || null;
      if (!url || typeof window === "undefined") {
        return;
      }

      // In Anything builder the app is often inside an iframe.
      // Prefer popup, fallback to same-page navigation.
      try {
        const popup = window.open(url, "_blank", "popup");
        if (!popup) {
          window.location.href = url;
        }
      } catch {
        window.location.href = url;
      }
    },
  });

  const workspaces = useMemo(() => data?.workspaces || [], [data]);
  const currentWorkspaceId = data?.currentWorkspaceId || null;

  // ✅ If localStorage has no workspaceId yet, persist the server-chosen workspace
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (desiredWorkspaceId) return;
    if (!currentWorkspaceId) return;
    setStoredWorkspaceId(currentWorkspaceId);
  }, [desiredWorkspaceId, currentWorkspaceId]);

  const currentRole = useMemo(() => {
    const found = workspaces.find(
      (w) => Number(w.id) === Number(currentWorkspaceId),
    );
    return found?.role || null;
  }, [workspaces, currentWorkspaceId]);

  const currentName = useMemo(() => {
    const found = workspaces.find(
      (w) => Number(w.id) === Number(currentWorkspaceId),
    );
    return found?.name || null;
  }, [workspaces, currentWorkspaceId]);

  const onChangeWorkspace = useCallback(
    (e) => {
      const n = Number(e.target.value);
      if (!Number.isFinite(n) || n <= 0) return;
      setStoredWorkspaceId(n);
      if (typeof window !== "undefined") {
        window.location.reload();
      }
    },
    [setStoredWorkspaceId],
  );

  const onCreate = useCallback(async () => {
    if (createMutation.isPending) return;
    if (typeof window === "undefined") return;

    const name = await showPromptDialog({
      title: "新しいワークスペースを作成",
      message: "新しいworkspace名を入力してください",
      placeholder: "workspace名",
      confirmLabel: "作成",
      cancelLabel: "キャンセル",
    });
    if (!name) return;
    const trimmed = name.trim();
    if (!trimmed) return;

    createMutation.mutate(trimmed);
  }, [createMutation]);

  const onUpgrade = useCallback(() => {
    if (upgradeMutation.isPending) return;
    upgradeMutation.mutate();
  }, [upgradeMutation]);

  const onOpenSettings = useCallback(() => {
    if (typeof window === "undefined") return;
    window.location.href = "/settings";
  }, []);

  const errText = queryError ? queryError.message : null;
  const errStatus = queryError?.status || null;
  const isAuthSessionUnavailable = errStatus === 503;

  const callbackUrl = useMemo(() => {
    if (typeof window === "undefined") return "/";
    return `${window.location.pathname}${window.location.search || ""}`;
  }, []);

  const signinHref = useMemo(() => {
    const encoded = encodeURIComponent(callbackUrl);
    return `/account/signin?callbackUrl=${encoded}`;
  }, [callbackUrl]);

  const onReload = useCallback(() => {
    if (typeof window === "undefined") return;
    window.location.reload();
  }, []);

  const onLoginInNewTab = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      window.open(signinHref, "_blank");
    } catch {
      // fallback
      window.location.href = signinHref;
    }
  }, [signinHref]);

  const onLoginTopLevel = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      const topWindow = window.top;
      if (topWindow && topWindow.location) {
        topWindow.location.href = signinHref;
        return;
      }
    } catch {
      // ignore
    }
    window.location.href = signinHref;
  }, [signinHref]);

  if (collapsed) {
    // collapsed時は見た目が崩れやすいので、表示しない（切替は展開して行う）
    return null;
  }

  return (
    <div className="px-2 pt-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Building2 className="w-4 h-4 text-[#6B7280]" />
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-xs text-[#6B7280] truncate hover:underline"
            title="設定を開く"
          >
            {currentName ? currentName : "Workspace"}
          </button>
        </div>

        {/* Upgrade / 作成 ボタンは設定メニューに移動済みのため非表示 */}
      </div>

      <div className="mt-2">
        {isLoading ? (
          <div className="text-[11px] text-[#6B7280]">読み込み中...</div>
        ) : isAuthSessionUnavailable ? (
          <div className="text-[11px] text-[#111827]">
            <div className="text-red-700 font-medium">
              認証セッションを取得できませんでした
            </div>
            <div className="mt-1 text-[#6B7280] leading-relaxed">
              Build環境の制約で、ログインCookieが保存・送信されない場合があります。
              <br />
              まずは次のいずれかを試してください。
            </div>
            {errText ? (
              <div className="mt-1 text-red-600 truncate" title={errText}>
                {errText}
              </div>
            ) : null}
            <div className="mt-2 flex flex-col gap-2">
              <button
                type="button"
                onClick={onReload}
                className="w-full text-left px-2 py-1 text-[11px] rounded border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]"
              >
                再読み込み
              </button>
              <button
                type="button"
                onClick={onLoginInNewTab}
                className="w-full text-left px-2 py-1 text-[11px] rounded border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]"
              >
                別タブでログイン
              </button>
              <button
                type="button"
                onClick={onLoginTopLevel}
                className="w-full text-left px-2 py-1 text-[11px] rounded border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]"
              >
                トップレベルでログイン（iframe外）
              </button>
            </div>
          </div>
        ) : errText ? (
          <div className="text-[11px] text-red-600 truncate" title={errText}>
            {errText}
          </div>
        ) : (
          <select
            value={currentWorkspaceId ? String(currentWorkspaceId) : ""}
            onChange={onChangeWorkspace}
            className="w-full text-xs border border-[#E5E7EB] rounded px-2 py-1 bg-white"
          >
            {workspaces.map((w) => {
              const label = w?.systemKey
                ? `${w.name} (${w.systemKey})`
                : w.name;
              return (
                <option key={String(w.id)} value={String(w.id)}>
                  {label}
                </option>
              );
            })}
          </select>
        )}
      </div>

      {createMutation.isError ? (
        <div className="mt-1 text-[11px] text-red-600">
          {createMutation.error?.message || "workspaceの作成に失敗しました"}
        </div>
      ) : null}

      {upgradeMutation.isError ? (
        <div className="mt-1 text-[11px] text-red-600">
          {upgradeMutation.error?.message || "Upgradeの開始に失敗しました"}
        </div>
      ) : null}

      <div className="mt-2 border-b border-[#E5E7EB]" />
    </div>
  );
}
