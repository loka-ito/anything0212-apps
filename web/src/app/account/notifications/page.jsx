"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
import { HeaderBar } from "@/components/HeaderBar";

function DismissibleNotice({ tone = "success", children, onClose }) {
  const toneClass =
    tone === "error"
      ? "text-[#991B1B] bg-[#FEE2E2] border-[#FCA5A5]"
      : "text-[#065F46] bg-[#D1FAE5] border-[#6EE7B7]";

  return (
    <div
      className={`flex items-start justify-between gap-3 text-sm border px-3 py-2 rounded-xl ${toneClass}`}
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

async function fetchNotificationSettings() {
  const res = await apiFetch("/api/account/notifications");
  if (res.status === 401) {
    return { authStatus: 401, data: null };
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `When fetching /api/account/notifications, the response was [${
        res.status
      }] ${res.statusText}${body ? ` ${body}` : ""}`,
    );
  }

  const json = await res.json().catch(() => null);
  if (!json?.success) {
    throw new Error(json?.error?.message || "通知設定の取得に失敗しました");
  }

  return { authStatus: 200, data: json?.data || null };
}

export default function AccountNotificationsPage() {
  const [localError, setLocalError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [localEnabled, setLocalEnabled] = useState(true);

  const settingsQuery = useQuery({
    queryKey: ["account-notifications"],
    queryFn: fetchNotificationSettings,
    refetchOnWindowFocus: false,
  });

  const settings = settingsQuery.data?.data || null;
  const authStatus = settingsQuery.data?.authStatus || null;
  const email = settings?.email ? String(settings.email) : "";

  const callbackUrl = useMemo(() => {
    if (typeof window === "undefined") return "/account/notifications";
    return `${window.location.pathname}${window.location.search || ""}`;
  }, []);

  const signinHref = useMemo(() => {
    const encoded = encodeURIComponent(callbackUrl);
    return `/account/signin?callbackUrl=${encoded}`;
  }, [callbackUrl]);

  useEffect(() => {
    if (typeof settings?.runCompletionEmailEnabled === "boolean") {
      setLocalEnabled(settings.runCompletionEmailEnabled);
    } else {
      setLocalEnabled(true);
    }
  }, [settings?.runCompletionEmailEnabled]);

  const mutation = useMutation({
    mutationFn: async ({ enabled }) => {
      const res = await apiFetch("/api/account/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runCompletionEmailEnabled: enabled }),
      });

      if (res.status === 401) {
        const err = new Error("ログインが必要です");
        err.status = 401;
        throw err;
      }

      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || "通知設定の更新に失敗しました");
      }
      return json.data;
    },
    onSuccess: (data) => {
      setLocalError(null);
      setSuccessMessage(
        data?.runCompletionEmailEnabled
          ? "データ取得完了メールを有効にしました"
          : "データ取得完了メールを無効にしました",
      );
      if (typeof data?.runCompletionEmailEnabled === "boolean") {
        setLocalEnabled(data.runCompletionEmailEnabled);
      }
    },
    onError: (e) => {
      console.error(e);
      setSuccessMessage(null);
      setLocalError(e?.message || "通知設定の更新に失敗しました");
      if (typeof settings?.runCompletionEmailEnabled === "boolean") {
        setLocalEnabled(settings.runCompletionEmailEnabled);
      }
    },
  });

  const onToggle = useCallback(() => {
    if (mutation.isPending) return;
    setLocalError(null);
    setSuccessMessage(null);
    const next = !localEnabled;
    setLocalEnabled(next);
    mutation.mutate({ enabled: next });
  }, [localEnabled, mutation]);

  return (
    <>
      <HeaderBar subtitle="アカウント" title="通知" />
      <div className="w-full min-h-[calc(100vh-var(--header-height))] bg-[#F5F5F7] px-4 sm:px-6 lg:px-10 py-6">
        <div className="mx-auto max-w-3xl">
          {authStatus === 401 ? (
            <div className="bg-white border border-[#D2D2D7] rounded-[20px] p-6 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
              <div className="text-lg font-semibold text-[#111827]">
                ログインが必要です
              </div>
              <div className="mt-2 text-sm text-[#6B7280]">
                通知設定を変更するにはログインしてください。
              </div>
              <div className="mt-4">
                <a
                  href={signinHref}
                  className="inline-flex items-center px-4 py-2 text-sm rounded-xl bg-[#007AFF] text-white hover:bg-[#006BE6]"
                >
                  ログイン
                </a>
              </div>
            </div>
          ) : null}

          {authStatus !== 401 ? (
            <>
              {localError ? (
                <div className="mb-5">
                  <DismissibleNotice
                    tone="error"
                    onClose={() => setLocalError(null)}
                  >
                    {localError}
                  </DismissibleNotice>
                </div>
              ) : null}

              {successMessage ? (
                <div className="mb-5">
                  <DismissibleNotice onClose={() => setSuccessMessage(null)}>
                    {successMessage}
                  </DismissibleNotice>
                </div>
              ) : null}

              <section className="bg-gradient-to-b from-white to-[#F8FAFF] border border-[#D2D2D7] rounded-[20px] p-5 sm:p-6 shadow-[0_10px_28px_rgba(2,6,23,0.06)]">
                <div className="text-sm font-semibold text-[#111827]">
                  メール通知
                </div>
                <p className="mt-2 text-sm leading-6 text-[#6B7280]">
                  データ取得が完了したときにメールで通知します。
                </p>

                <div className="mt-5 rounded-2xl border border-[#E5E7EB] bg-white/90 px-4 py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-[#111827]">
                      データ取得の完了時に通知する
                    </div>
                    <div className="mt-1 text-xs text-[#6B7280]">
                      デフォルトはONです。いつでも変更できます。
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={localEnabled}
                    aria-label="データ取得完了メール通知"
                    onClick={onToggle}
                    disabled={mutation.isPending || settingsQuery.isLoading}
                    className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                      localEnabled ? "bg-[#34C759]" : "bg-[#D1D5DB]"
                    } ${mutation.isPending ? "opacity-70" : ""}`}
                  >
                    <span
                      className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                        localEnabled ? "translate-x-5" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>

                <div className="mt-4">
                  <label className="text-xs text-[#6B7280]">
                    送信先メールアドレス
                  </label>
                  <input
                    type="text"
                    value={email || "未設定"}
                    disabled
                    readOnly
                    className="mt-1 w-full border border-[#D2D2D7] rounded-xl px-3 py-2 text-sm bg-[#F3F4F6] text-[#4B5563]"
                  />
                  <div className="mt-2 text-xs text-[#9CA3AF]">
                    送信先はログイン中アカウントのメールアドレスに固定されています。
                  </div>
                </div>
              </section>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}
