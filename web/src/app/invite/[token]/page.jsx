"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import apiFetch, { setStoredWorkspaceId } from "@/utils/apiFetch";
import useUser from "@/utils/useUser";

async function acceptInvite(token) {
  const res = await apiFetch("/api/workspaces/invites/accept", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    const err = new Error(
      json?.error?.message ||
        `招待の受諾に失敗しました: [${res.status}] ${res.statusText}`,
    );
    err.status = res.status;
    err.code = json?.error?.code || null;
    throw err;
  }
  return json.data;
}

function safeReadSearchParam(key) {
  if (typeof window === "undefined") return null;
  try {
    const sp = new URLSearchParams(window.location.search || "");
    const v = sp.get(key);
    return v && typeof v === "string" ? v : null;
  } catch {
    return null;
  }
}

function DismissibleNotice({ tone = "success", children }) {
  const toneClass =
    tone === "error"
      ? "text-[#991B1B] bg-[#FEE2E2] border-[#FCA5A5]"
      : "text-[#065F46] bg-[#D1FAE5] border-[#6EE7B7]";
  return (
    <div className={`mt-4 text-sm border rounded px-3 py-2 ${toneClass}`}>
      {children}
    </div>
  );
}

export default function InviteAcceptPage({ params }) {
  const { data: user, loading } = useUser();

  const token = useMemo(() => {
    const t = params?.token;
    return typeof t === "string" ? t : "";
  }, [params]);

  const autoAccept = useMemo(() => {
    const v = safeReadSearchParam("autoAccept");
    return v === "1" || v === "true";
  }, []);

  const callbackUrl = useMemo(() => {
    if (!token) return "/invite";
    return `/invite/${encodeURIComponent(token)}`;
  }, [token]);

  const signinHref = useMemo(() => {
    const encoded = encodeURIComponent(callbackUrl);
    return `/account/signin?callbackUrl=${encoded}`;
  }, [callbackUrl]);

  const signupHref = useMemo(() => {
    const encoded = encodeURIComponent(callbackUrl);
    const it = encodeURIComponent(token);
    return `/account/signup?inviteToken=${it}&callbackUrl=${encoded}`;
  }, [callbackUrl, token]);

  const mutation = useMutation({
    mutationFn: acceptInvite,
    onSuccess: (data) => {
      const workspaceId = data?.workspace?.id;
      if (workspaceId) {
        setStoredWorkspaceId(workspaceId);
      }

      if (typeof window !== "undefined") {
        window.location.href = "/creators";
      }
    },
  });

  const onAccept = useCallback(() => {
    if (!token) return;
    if (mutation.isPending) return;
    mutation.mutate(token);
  }, [token, mutation]);

  // Auto-accept (used after invite-based signup)
  useEffect(() => {
    if (!autoAccept) return;
    if (!token) return;
    if (loading) return;
    if (!user) return;
    if (mutation.isPending || mutation.isSuccess || mutation.isError) return;

    mutation.mutate(token);
  }, [autoAccept, token, user, loading, mutation]);

  const errorCode = mutation.isError ? mutation.error?.code : null;

  const errorText = mutation.isError
    ? errorCode === "INVITE_NOT_FOUND" || errorCode === "INVITE_EXPIRED"
      ? "この招待は無効です"
      : mutation.error?.message || "招待の受諾に失敗しました"
    : null;

  const isAuthed = Boolean(user);

  return (
    <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-6 font-inter">
      <div className="w-full max-w-[560px] bg-white border border-[#D2D2D7] rounded-[18px] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="text-2xl font-semibold text-[#111827] tracking-[-0.01em]">
          招待を受け取る
        </div>
        <div className="mt-2 text-sm text-[#6B7280]">
          このリンクから workspace に参加します。
        </div>

        {!isAuthed ? (
          <div className="mt-5">
            <div className="text-sm text-[#6B7280]">
              参加するにはログインが必要です。招待メールの宛先と同じメールでログインしてください。
            </div>
            <div className="mt-4 flex flex-col sm:flex-row gap-2">
              <a
                href={signinHref}
                className="px-4 py-2 rounded-lg bg-[#007AFF] text-white text-sm text-center hover:bg-[#006BE6]"
              >
                ログイン
              </a>
              <a
                href={signupHref}
                className="px-4 py-2 rounded-lg border border-[#D2D2D7] bg-white text-sm text-center text-[#111827] hover:bg-[#F5F5F7]"
              >
                新規登録
              </a>
            </div>
          </div>
        ) : (
          <div className="mt-5 flex items-center gap-2">
            <button
              type="button"
              onClick={onAccept}
              disabled={!token || mutation.isPending}
              className="px-4 py-2 rounded-lg bg-[#007AFF] text-white text-sm hover:bg-[#006BE6] disabled:opacity-60"
            >
              {mutation.isPending ? "参加中..." : "参加する"}
            </button>
            <a
              href="/"
              className="px-4 py-2 rounded-lg border border-[#D2D2D7] bg-white text-sm text-[#111827] hover:bg-[#F5F5F7]"
            >
              戻る
            </a>
          </div>
        )}

        {errorText ? (
          <DismissibleNotice tone="error">{errorText}</DismissibleNotice>
        ) : null}

        {mutation.isSuccess ? (
          <DismissibleNotice tone="success">
            参加しました。移動します...
          </DismissibleNotice>
        ) : null}

        {autoAccept && isAuthed && !mutation.isSuccess && !errorText ? (
          <div className="mt-3 text-xs text-[#6B7280]">参加処理中です...</div>
        ) : null}
      </div>
    </div>
  );
}
