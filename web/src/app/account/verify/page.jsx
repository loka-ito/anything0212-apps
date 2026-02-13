"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";

function readParam(name) {
  if (typeof window === "undefined") return null;
  try {
    const sp = new URLSearchParams(window.location.search);
    const v = sp.get(name);
    return v;
  } catch {
    return null;
  }
}

function errorLabel(code) {
  const c = String(code || "");
  if (c === "missing_token") return "認証トークンがありません。";
  // Used by the /account/verify-email page flow (page -> POST API)
  if (c === "invalid_or_expired")
    return "認証リンクが無効、または有効期限切れです。";
  if (c === "invalid_token") return "認証リンクが無効です。";
  if (c === "expired") return "認証リンクの有効期限が切れています。";
  if (c === "user_not_found") return "ユーザーが見つかりませんでした。";
  if (c === "server_error") return "サーバーエラーが発生しました。";
  return null;
}

async function fetchStatus() {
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

export default function VerifyPage() {
  const [localNotice, setLocalNotice] = useState(null);
  const [cooldownUntil, setCooldownUntil] = useState(null);

  const errParam = useMemo(() => readParam("error"), []);
  const signupParam = useMemo(() => readParam("signup"), []);

  const statusQuery = useQuery({
    queryKey: ["email-verification-status"],
    queryFn: fetchStatus,
    refetchOnWindowFocus: false,
  });

  const authStatus = statusQuery.data?.authStatus;
  const data = statusQuery.data?.payload?.data;

  const isVerified = Boolean(data?.isVerified);
  const email = data?.email ? String(data.email) : null;

  const resendMutation = useMutation({
    mutationFn: async () => {
      const res = await apiFetch("/api/account/resend-verification", {
        method: "POST",
      });

      if (res.status === 401) {
        const err = new Error("ログインが必要です。");
        err.status = 401;
        throw err;
      }

      // Always {success:true} on purpose
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(
          `When posting /api/account/resend-verification, the response was [${
            res.status
          }] ${res.statusText}${body ? ` ${body}` : ""}`,
        );
      }

      return true;
    },
    onSuccess: () => {
      setLocalNotice(
        "認証メールを送信しました。届かない場合は迷惑メールもご確認ください。",
      );
      const next = Date.now() + 60 * 1000;
      setCooldownUntil(next);
    },
    onError: (e) => {
      console.error(e);
      setLocalNotice(e?.message || "送信に失敗しました");
    },
  });

  const canResend = useMemo(() => {
    if (resendMutation.isPending) return false;
    if (!cooldownUntil) return true;
    return Date.now() >= cooldownUntil;
  }, [resendMutation.isPending, cooldownUntil]);

  const cooldownLabel = useMemo(() => {
    if (!cooldownUntil) return null;
    const left = Math.ceil((cooldownUntil - Date.now()) / 1000);
    if (left <= 0) return null;
    return `再送は ${left} 秒後に可能です`;
  }, [cooldownUntil]);

  // Auto-send after signup redirect
  useEffect(() => {
    if (signupParam !== "1") return;
    if (authStatus !== 200) return;
    if (isVerified) return;
    if (resendMutation.isPending) return;
    // Fire once
    resendMutation.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signupParam, authStatus, isVerified]);

  const onResend = useCallback(() => {
    setLocalNotice(null);
    resendMutation.mutate();
  }, [resendMutation]);

  const errLabel = useMemo(() => errorLabel(errParam), [errParam]);

  if (statusQuery.isLoading) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#F5F5F7] p-6 font-inter">
        <div className="text-sm text-[#6B7280]">読み込み中...</div>
      </div>
    );
  }

  if (authStatus === 401) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#F5F5F7] p-6 font-inter">
        <div className="w-full max-w-md bg-white border border-[#D2D2D7] rounded-[18px] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <h1 className="text-2xl font-semibold tracking-[-0.01em] text-[#111827]">
            メール認証
          </h1>
          <p className="mt-2 text-sm text-[#6B7280]">
            認証メールの再送はログイン後に行えます。
          </p>
          <div className="mt-4">
            <a
              href="/account/signin?callbackUrl=/account/verify"
              className="inline-flex items-center px-3 py-2 text-sm rounded-lg bg-[#007AFF] text-white hover:bg-[#006BE6]"
            >
              ログイン
            </a>
          </div>
        </div>
      </div>
    );
  }

  const errorMessage = statusQuery.error
    ? statusQuery.error?.message || "エラーが発生しました"
    : null;

  const title = isVerified
    ? "メール認証は完了しています"
    : "メール認証が完了していません";

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#F5F5F7] p-6 font-inter">
      <div className="w-full max-w-md bg-white border border-[#D2D2D7] rounded-[18px] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-[#111827]">
          {title}
        </h1>

        {email ? (
          <div className="mt-2 text-sm text-[#6B7280]">{email}</div>
        ) : null}

        {errLabel ? (
          <div className="mt-4 text-sm text-[#991B1B] bg-[#FEE2E2] border border-[#FCA5A5] px-3 py-2 rounded">
            {errLabel}
          </div>
        ) : null}

        {errorMessage ? (
          <div className="mt-4 text-sm text-[#991B1B] bg-[#FEE2E2] border border-[#FCA5A5] px-3 py-2 rounded">
            {errorMessage}
          </div>
        ) : null}

        {localNotice ? (
          <div className="mt-4 text-sm text-[#065F46] bg-[#D1FAE5] border border-[#6EE7B7] px-3 py-2 rounded">
            {localNotice}
          </div>
        ) : null}

        {!isVerified ? (
          <div className="mt-5">
            <button
              type="button"
              onClick={onResend}
              disabled={!canResend}
              className={`w-full rounded-lg text-white text-sm py-2 ${
                canResend ? "bg-[#007AFF] hover:bg-[#006BE6]" : "bg-[#9CA3AF]"
              }`}
            >
              {resendMutation.isPending ? "送信中..." : "認証メールを再送"}
            </button>

            {cooldownLabel ? (
              <div className="mt-2 text-xs text-[#6B7280]">{cooldownLabel}</div>
            ) : (
              <div className="mt-2 text-xs text-[#6B7280]">
                連続送信を防ぐため、再送にはクールダウンがあります。
              </div>
            )}

            <div className="mt-4 text-xs text-[#6B7280] leading-5">
              メールが届かない場合は、迷惑メールフォルダもご確認ください。
              <br />
              本番では送信元ドメイン（Resend）設定が必要です。
            </div>
          </div>
        ) : (
          <div className="mt-5 flex gap-2">
            <a
              href="/"
              className="flex-1 text-center rounded-lg border border-[#D2D2D7] bg-white hover:bg-[#F5F5F7] text-sm py-2"
            >
              ホームへ
            </a>
            <a
              href="/account/security"
              className="flex-1 text-center rounded-lg bg-[#007AFF] text-white hover:bg-[#006BE6] text-sm py-2"
            >
              セキュリティへ
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
