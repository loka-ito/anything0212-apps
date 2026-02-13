"use client";

import { useMemo, useState, useCallback, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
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

async function fetchEmailStatus() {
  const res = await apiFetch("/api/account/email-verification-status");
  if (res.status === 401) {
    return { authStatus: 401, payload: null };
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `When fetching /api/account/email-verification-status, the response was [${
        res.status
      }] ${res.statusText}${body ? ` ${body}` : ""}`,
    );
  }
  const json = await res.json().catch(() => null);
  if (!json?.success) {
    throw new Error(json?.error?.message || "認証状態の取得に失敗しました");
  }
  return { authStatus: 200, payload: json };
}

export default function SettingsSecurityPage() {
  // NOTE: Sidebar + main left padding are provided by AppShell (root layout).

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newPassword2, setNewPassword2] = useState("");
  const [localError, setLocalError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [isEmailWarningDismissed, setIsEmailWarningDismissed] = useState(false);

  const emailStatusQuery = useQuery({
    queryKey: ["email-verification-status"],
    queryFn: fetchEmailStatus,
    refetchOnWindowFocus: false,
  });

  const emailStatus = emailStatusQuery.data?.payload?.data;
  const isEmailVerified = Boolean(emailStatus?.isVerified);

  useEffect(() => {
    if (!isEmailVerified) {
      setIsEmailWarningDismissed(false);
    }
  }, [isEmailVerified]);

  const callbackUrl = useMemo(() => {
    if (typeof window === "undefined") return "/settings/security";
    return `${window.location.pathname}${window.location.search || ""}`;
  }, []);

  const signinHref = useMemo(() => {
    const encoded = encodeURIComponent(callbackUrl);
    return `/account/signin?callbackUrl=${encoded}`;
  }, [callbackUrl]);

  const changePasswordMutation = useMutation({
    mutationFn: async ({ currentPassword, newPassword }) => {
      const res = await apiFetch("/api/account/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      if (res.status === 401) {
        const err = new Error("ログインが必要です。");
        err.status = 401;
        throw err;
      }

      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `パスワード変更に失敗しました（${res.status}）`,
        );
      }

      return json;
    },
    onSuccess: () => {
      setSuccess(true);
      setLocalError(null);
      setCurrentPassword("");
      setNewPassword("");
      setNewPassword2("");
    },
    onError: (e) => {
      console.error(e);
      setSuccess(false);
      setLocalError(e?.message || "パスワード変更に失敗しました");
    },
  });

  const onSubmit = useCallback(() => {
    setSuccess(false);
    setLocalError(null);

    if (!currentPassword || !newPassword) {
      setLocalError("現在のパスワードと新しいパスワードを入力してください");
      return;
    }
    if (newPassword.length < 8) {
      setLocalError("新しいパスワードは8文字以上にしてください");
      return;
    }
    if (newPassword !== newPassword2) {
      setLocalError("新しいパスワード（確認）が一致しません");
      return;
    }

    changePasswordMutation.mutate({
      currentPassword,
      newPassword,
    });
  }, [currentPassword, newPassword, newPassword2, changePasswordMutation]);

  const isPending = changePasswordMutation.isPending;
  const isAuthRequired = changePasswordMutation.error?.status === 401;

  return (
    <>
      <HeaderBar subtitle="設定" title="セキュリティ" />
      <div className="w-full min-h-[calc(100vh-var(--header-height))] bg-[#F5F5F7] px-4 sm:px-6 lg:px-10 py-6">
        <div className="mx-auto max-w-3xl">
          {!emailStatusQuery.isLoading &&
          emailStatusQuery.data?.authStatus === 200 &&
          !isEmailVerified &&
          !isEmailWarningDismissed ? (
            <div className="mb-5">
              <DismissibleNotice
                tone="warning"
                onClose={() => setIsEmailWarningDismissed(true)}
              >
                <div>
                  <div className="text-sm font-semibold">
                    メール認証が完了していません
                  </div>
                  <div className="mt-1">
                    未認証の状態では、招待作成・Run実行・課金などの操作がブロックされます。受信箱を確認して、メール認証を完了してください。
                  </div>
                  <div className="mt-2">
                    <a
                      href="/account/verify"
                      className="inline-flex items-center px-3 py-1.5 text-xs rounded bg-[#007AFF] text-white hover:bg-[#006BE6]"
                    >
                      認証ページを開く
                    </a>
                  </div>
                </div>
              </DismissibleNotice>
            </div>
          ) : null}

          {isAuthRequired ? (
            <div className="mb-5 bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <div className="text-sm font-semibold text-[#111827]">
                ログインが必要です
              </div>
              <div className="mt-2 text-sm text-[#6B7280]">
                続行するにはログインしてください。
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
          ) : null}

          <div className="bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-sm font-semibold text-[#111827]">
              パスワード変更
            </div>
            <div className="mt-2 text-sm text-[#6B7280] leading-6">
              セキュリティのため、強いパスワード（8文字以上）を設定してください。
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <div className="text-xs text-[#6B7280]">現在のパスワード</div>
                <input
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  type="password"
                  autoComplete="current-password"
                  className="mt-1 w-full border border-[#D2D2D7] rounded-lg px-3 py-2 text-sm bg-white"
                />
              </div>

              <div>
                <div className="text-xs text-[#6B7280]">新しいパスワード</div>
                <input
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  type="password"
                  autoComplete="new-password"
                  className="mt-1 w-full border border-[#D2D2D7] rounded-lg px-3 py-2 text-sm bg-white"
                />
              </div>

              <div>
                <div className="text-xs text-[#6B7280]">
                  新しいパスワード（確認）
                </div>
                <input
                  value={newPassword2}
                  onChange={(e) => setNewPassword2(e.target.value)}
                  type="password"
                  autoComplete="new-password"
                  className="mt-1 w-full border border-[#D2D2D7] rounded-lg px-3 py-2 text-sm bg-white"
                />
              </div>

              {localError ? (
                <DismissibleNotice
                  tone="error"
                  onClose={() => setLocalError(null)}
                >
                  {localError}
                </DismissibleNotice>
              ) : null}

              {success ? (
                <DismissibleNotice
                  tone="success"
                  onClose={() => setSuccess(false)}
                >
                  パスワードを更新しました。
                </DismissibleNotice>
              ) : null}

              <button
                type="button"
                onClick={onSubmit}
                disabled={isPending}
                className={`w-full rounded-lg text-white text-sm py-2 ${
                  !isPending
                    ? "bg-[#007AFF] hover:bg-[#006BE6]"
                    : "bg-[#9CA3AF]"
                }`}
              >
                {isPending ? "処理中..." : "変更する"}
              </button>
            </div>
          </div>

          <div className="mt-5 bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-sm font-semibold text-[#111827]">
              ログアウト
            </div>
            <div className="mt-2 text-sm text-[#6B7280] leading-6">
              作業を終えたらログアウトしてください。
            </div>
            <div className="mt-4">
              <a
                href="/account/logout"
                className="inline-flex items-center px-4 py-2 text-sm rounded bg-[#007AFF] text-white hover:bg-[#006BE6]"
              >
                ログアウト
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
