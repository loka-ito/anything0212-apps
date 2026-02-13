"use client";

import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiFetch, { setStoredWorkspaceId } from "@/utils/apiFetch";
import { HeaderBar } from "@/components/HeaderBar";

function DismissibleNotice({ tone = "success", children, onClose }) {
  const toneClass =
    tone === "error"
      ? "text-[#991B1B] bg-[#FEE2E2] border-[#FCA5A5]"
      : tone === "warning"
        ? "text-[#92400E] bg-[#FEF3C7] border-[#FCD34D]"
        : "text-[#065F46] bg-[#D1FAE5] border-[#6EE7B7]";

  return (
    <div
      className={`flex items-start justify-between gap-3 text-sm border px-3 py-2 rounded ${toneClass}`}
    >
      <div className="min-w-0">{children}</div>
      <button
        type="button"
        onClick={onClose}
        aria-label="閉じる"
        className="shrink-0 rounded px-1 leading-none opacity-80 hover:opacity-100"
      >
        ×
      </button>
    </div>
  );
}

async function fetchWorkspaceContext() {
  const res = await apiFetch("/api/workspaces");
  if (res.status === 401) {
    return { authStatus: 401 };
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `When fetching /api/workspaces, the response was [${res.status}] ${
        res.statusText
      }${body ? ` ${body}` : ""}`,
    );
  }
  const json = await res.json().catch(() => null);
  if (!json?.success) {
    throw new Error(
      json?.error?.message || "workspace情報の取得に失敗しました",
    );
  }

  const currentWorkspaceId = json?.data?.currentWorkspaceId ?? null;
  const workspaces = Array.isArray(json?.data?.workspaces)
    ? json.data.workspaces
    : [];

  const current = workspaces.find(
    (w) => String(w?.id) === String(currentWorkspaceId),
  );

  return {
    authStatus: 200,
    currentWorkspaceId,
    currentWorkspaceName: current?.name || "",
    role: current?.role || null,
  };
}

async function renameWorkspace({ workspaceId, name }) {
  const res = await apiFetch(`/api/workspaces/${workspaceId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    const msg =
      json?.error?.message ||
      `workspace名の変更に失敗しました: [${res.status}] ${res.statusText}`;
    const err = new Error(msg);
    err.status = res.status;
    err.code = json?.error?.code || null;
    throw err;
  }

  return json.data;
}

async function createWorkspace({ name }) {
  const res = await apiFetch("/api/workspaces", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    const msg =
      json?.error?.message ||
      `workspaceの作成に失敗しました: [${res.status}] ${res.statusText}`;
    const err = new Error(msg);
    err.status = res.status;
    err.code = json?.error?.code || null;
    throw err;
  }

  return json.data;
}

export default function SettingsWorkspacePage() {
  // NOTE: Sidebar + main left padding are provided by AppShell (root layout).
  const queryClient = useQueryClient();

  const ctxQuery = useQuery({
    queryKey: ["settings-workspace-context"],
    queryFn: fetchWorkspaceContext,
    refetchOnWindowFocus: false,
  });

  const authStatus = ctxQuery.data?.authStatus || 200;
  const role = ctxQuery.data?.role || null;
  const canOwnerManage = role === "owner";

  const currentWorkspaceId = ctxQuery.data?.currentWorkspaceId || null;
  const currentWorkspaceName = ctxQuery.data?.currentWorkspaceName || "";

  const [renameValue, setRenameValue] = useState("");
  const [createValue, setCreateValue] = useState("");
  const [pageError, setPageError] = useState(null);
  const [pageSuccess, setPageSuccess] = useState(null);

  const renameMutation = useMutation({
    mutationFn: renameWorkspace,
    onSuccess: async () => {
      setPageSuccess("workspace名を変更しました");
      setPageError(null);
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      await queryClient.invalidateQueries({
        queryKey: ["settings-workspace-context"],
      });
    },
    onError: (err) => {
      console.error(err);
      setPageError(err?.message || "workspace名の変更に失敗しました");
      setPageSuccess(null);
    },
  });

  const createMutation = useMutation({
    mutationFn: createWorkspace,
    onSuccess: async (data) => {
      const newId = data?.workspace?.id || null;
      setPageSuccess("workspaceを作成しました");
      setPageError(null);
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });

      if (typeof window !== "undefined" && newId) {
        // 作成後は新workspaceに切り替える（分かりやすさ優先）
        setStoredWorkspaceId(newId);
        window.location.href = "/settings";
      }
    },
    onError: (err) => {
      console.error(err);
      setPageError(err?.message || "workspaceの作成に失敗しました");
      setPageSuccess(null);
    },
  });

  const callbackUrl = useMemo(() => {
    if (typeof window === "undefined") return "/settings/workspace";
    return `${window.location.pathname}${window.location.search || ""}`;
  }, []);

  const signinHref = useMemo(() => {
    const encoded = encodeURIComponent(callbackUrl);
    return `/account/signin?callbackUrl=${encoded}`;
  }, [callbackUrl]);

  const onSubmitRename = useCallback(() => {
    setPageError(null);
    setPageSuccess(null);

    if (!currentWorkspaceId) {
      setPageError("workspaceの選択に失敗しました");
      return;
    }

    const trimmed = String(renameValue || "").trim();
    if (!trimmed) {
      setPageError("新しいworkspace名を入力してください");
      return;
    }

    renameMutation.mutate({ workspaceId: currentWorkspaceId, name: trimmed });
  }, [currentWorkspaceId, renameValue, renameMutation]);

  const onSubmitCreate = useCallback(() => {
    setPageError(null);
    setPageSuccess(null);

    const trimmed = String(createValue || "").trim();
    if (!trimmed) {
      setPageError("workspace名を入力してください");
      return;
    }

    createMutation.mutate({ name: trimmed });
  }, [createValue, createMutation]);

  if (ctxQuery.isLoading) {
    return (
      <>
        <HeaderBar subtitle="設定" title="ワークスペース" />
        <div className="w-full bg-[#F5F5F7] px-4 sm:px-6 lg:px-10 py-10">
          <div className="mx-auto max-w-3xl text-sm text-[#6B7280]">
            読み込み中...
          </div>
        </div>
      </>
    );
  }

  if (authStatus === 401) {
    return (
      <>
        <HeaderBar subtitle="設定" title="ワークスペース" />
        <div className="min-h-screen bg-[#F5F5F7] font-inter flex items-center justify-center p-6">
          <div className="max-w-[520px] w-full bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-lg font-semibold text-[#111827]">
              ログインが必要です
            </div>
            <div className="mt-2 text-sm text-[#6B7280]">
              設定を開くにはログインしてください。
            </div>
            <div className="mt-4">
              <a
                href={signinHref}
                className="inline-flex items-center px-3 py-2 text-sm rounded bg-[#007AFF] text-white hover:bg-[#006BE6]"
              >
                ログイン
              </a>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (!canOwnerManage) {
    return (
      <>
        <HeaderBar subtitle="設定" title="ワークスペース" />
        <div className="w-full bg-[#F5F5F7] px-4 sm:px-6 lg:px-10 py-10">
          <div className="mx-auto max-w-3xl bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-lg font-semibold text-[#111827]">
              オーナーのみ操作できます
            </div>
            <div className="mt-2 text-sm text-[#6B7280]">
              ワークスペース名の変更や作成は、オーナーのみ可能です。
            </div>
            <div className="mt-4">
              <a
                href="/settings"
                className="inline-flex items-center px-3 py-2 text-sm rounded bg-[#007AFF] text-white hover:bg-[#006BE6]"
              >
                設定トップへ戻る
              </a>
            </div>
          </div>
        </div>
      </>
    );
  }

  const effectiveRenamePlaceholder = currentWorkspaceName
    ? `現在: ${currentWorkspaceName}`
    : "現在のworkspace名";

  const isRenamePending = renameMutation.isPending;
  const isCreatePending = createMutation.isPending;

  return (
    <>
      <HeaderBar subtitle="設定" title="ワークスペース" />
      <div className="w-full min-h-[calc(100vh-var(--header-height))] bg-[#F5F5F7] px-4 sm:px-6 lg:px-10 py-6">
        <div className="mx-auto max-w-3xl">
          {pageError ? (
            <div className="mb-4">
              <DismissibleNotice
                tone="error"
                onClose={() => setPageError(null)}
              >
                {pageError}
              </DismissibleNotice>
            </div>
          ) : null}

          {pageSuccess ? (
            <div className="mb-4">
              <DismissibleNotice
                tone="success"
                onClose={() => setPageSuccess(null)}
              >
                {pageSuccess}
              </DismissibleNotice>
            </div>
          ) : null}

          <div className="bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-sm font-semibold text-[#111827]">
              workspace名を変更
            </div>
            <div className="mt-2 text-sm text-[#6B7280]">
              現在選択中のworkspaceに対して変更します。
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                placeholder={effectiveRenamePlaceholder}
                className="w-full sm:flex-1 text-sm border border-[#D2D2D7] rounded px-3 py-2 bg-white"
              />
              <button
                type="button"
                onClick={onSubmitRename}
                disabled={isRenamePending}
                className="inline-flex items-center justify-center px-3 py-2 text-sm rounded bg-[#007AFF] text-white hover:bg-[#006BE6] disabled:opacity-60"
              >
                {isRenamePending ? "変更中..." : "変更する"}
              </button>
            </div>
          </div>

          <div className="mt-4 bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-sm font-semibold text-[#111827]">
              workspaceを作成
            </div>
            <div className="mt-2 text-sm text-[#6B7280]">
              新しいworkspaceを作成し、作成後は自動で切り替えます。
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                value={createValue}
                onChange={(e) => setCreateValue(e.target.value)}
                placeholder="新しいworkspace名"
                className="w-full sm:flex-1 text-sm border border-[#D2D2D7] rounded px-3 py-2 bg-white"
              />
              <button
                type="button"
                onClick={onSubmitCreate}
                disabled={isCreatePending}
                className="inline-flex items-center justify-center px-3 py-2 text-sm rounded border border-[#D2D2D7] text-[#1D1D1F] bg-white hover:bg-[#F5F5F7] disabled:opacity-60"
              >
                {isCreatePending ? "作成中..." : "作成する"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
