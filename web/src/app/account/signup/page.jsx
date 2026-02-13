"use client";

import { useMemo, useState } from "react";
import useAuth from "@/utils/useAuth";

function buildInviteCallbackUrl(inviteToken, rawCallbackUrl) {
  const token = typeof inviteToken === "string" ? inviteToken.trim() : "";
  if (!token) return rawCallbackUrl;

  const base = `/invite/${encodeURIComponent(token)}`;

  // ensure autoAccept=1 is set
  try {
    const hasQuery = base.includes("?");
    const full = hasQuery ? base : `${base}?autoAccept=1`;
    if (hasQuery) {
      const u = new URL(full, "https://example.invalid");
      u.searchParams.set("autoAccept", "1");
      return `${u.pathname}${u.search}`;
    }
    return full;
  } catch {
    return `${base}?autoAccept=1`;
  }
}

export default function SignUpPage() {
  const { signUpWithCredentials } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const { callbackUrl, inviteToken } = useMemo(() => {
    if (typeof window === "undefined") {
      return { callbackUrl: null, inviteToken: null };
    }
    try {
      const sp = new URLSearchParams(window.location.search || "");
      const cb = sp.get("callbackUrl");
      const it = sp.get("inviteToken");
      return {
        callbackUrl: cb && typeof cb === "string" ? cb : null,
        inviteToken: it && typeof it === "string" ? it : null,
      };
    } catch {
      return { callbackUrl: null, inviteToken: null };
    }
  }, []);

  const resolvedCallbackUrl = useMemo(() => {
    // Invite signup: redirect straight to invite page, which will auto-accept.
    if (inviteToken) {
      return buildInviteCallbackUrl(inviteToken, callbackUrl || null);
    }

    // Normal signup: land on verify page (existing behavior)
    return callbackUrl || "/account/verify?signup=1";
  }, [inviteToken, callbackUrl]);

  const signinHref = useMemo(() => {
    // Preserve inviteToken + callbackUrl when jumping to signin
    const parts = [];

    if (callbackUrl) {
      parts.push(`callbackUrl=${encodeURIComponent(callbackUrl)}`);
    } else if (inviteToken) {
      // fallback: if we have inviteToken but no callbackUrl, still send them back to invite page
      parts.push(
        `callbackUrl=${encodeURIComponent(
          `/invite/${encodeURIComponent(inviteToken)}`,
        )}`,
      );
    }

    // We intentionally do NOT pass inviteToken to signin (per the current flow);
    // invite page will still show mismatch errors if wrong email is used.
    const qs = parts.length ? `?${parts.join("&")}` : "";
    return `/account/signin${qs}`;
  }, [callbackUrl, inviteToken]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const em = email.trim();
    if (!em || !password) {
      setError("メールアドレスとパスワードを入力してください");
      return;
    }

    if (password.length < 8) {
      setError("パスワードは8文字以上にしてください");
      return;
    }

    if (password !== password2) {
      setError("パスワードが一致しません");
      return;
    }

    setLoading(true);
    try {
      // IMPORTANT: never rely on next-auth's automatic redirect for invite-based signup.
      // We always force navigation ourselves.
      const result = await signUpWithCredentials({
        email: em,
        password,
        callbackUrl: resolvedCallbackUrl,
        redirect: false,
      });

      const hasError = Boolean(result?.error);
      if (hasError) {
        console.error("signup failed", result?.error);
        setError("新規登録に失敗しました。既に登録済みの可能性があります。");
        setLoading(false);
        return;
      }

      if (typeof window !== "undefined") {
        window.location.replace(resolvedCallbackUrl);
      }
    } catch (err) {
      console.error(err);
      setError("新規登録に失敗しました。既に登録済みの可能性があります。");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#F5F5F7] p-6 font-inter">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md bg-white border border-[#D2D2D7] rounded-[18px] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
      >
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-[#111827]">
          新規登録
        </h1>
        <p className="mt-1 text-sm text-[#6B7280]">
          まずは Starter プラン購入前にアカウントを作成してください。
        </p>

        <div className="mt-5 space-y-4">
          <div>
            <label className="block text-xs text-[#6B7280]">
              メールアドレス
            </label>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              className="mt-1 w-full border border-[#D2D2D7] rounded-lg px-3 py-2 text-sm bg-white"
              placeholder="you@example.com"
              autoComplete="email"
            />
          </div>

          <div>
            <label className="block text-xs text-[#6B7280]">パスワード</label>
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              className="mt-1 w-full border border-[#D2D2D7] rounded-lg px-3 py-2 text-sm bg-white"
              placeholder="8文字以上"
              autoComplete="new-password"
            />
          </div>

          <div>
            <label className="block text-xs text-[#6B7280]">
              パスワード（確認）
            </label>
            <input
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
              type="password"
              className="mt-1 w-full border border-[#D2D2D7] rounded-lg px-3 py-2 text-sm bg-white"
              placeholder="もう一度入力"
              autoComplete="new-password"
            />
          </div>

          {error ? (
            <div className="text-sm text-[#991B1B] bg-[#FEE2E2] border border-[#FCA5A5] px-3 py-2 rounded-lg">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#007AFF] text-white text-sm py-2 hover:bg-[#006BE6] disabled:opacity-60"
          >
            {loading ? "処理中..." : "新規登録"}
          </button>

          <div className="text-sm text-[#6B7280]">
            既にアカウントがある場合は{" "}
            <a href={signinHref} className="text-[#007AFF] hover:underline">
              ログイン
            </a>
          </div>
        </div>
      </form>
    </div>
  );
}
