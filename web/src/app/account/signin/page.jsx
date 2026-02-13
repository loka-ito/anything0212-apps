"use client";

import { useMemo, useState } from "react";
import useAuth from "@/utils/useAuth";

export default function SignInPage() {
  const { signInWithCredentials } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const callbackUrl = useMemo(() => {
    if (typeof window === "undefined") return "/";
    try {
      const sp = new URLSearchParams(window.location.search || "");
      const cb = sp.get("callbackUrl");
      return cb && typeof cb === "string" ? cb : "/";
    } catch {
      return "/";
    }
  }, []);

  const signupHref = useMemo(() => {
    const encoded = encodeURIComponent(callbackUrl);
    return `/account/signup?callbackUrl=${encoded}`;
  }, [callbackUrl]);

  const forgotPasswordHref = useMemo(() => "/account/forgot-password", []);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const em = email.trim();
    if (!em || !password) {
      setError("メールアドレスとパスワードを入力してください");
      return;
    }

    setLoading(true);
    try {
      await signInWithCredentials({
        email: em,
        password,
        callbackUrl,
        redirect: true,
      });
    } catch (err) {
      console.error(err);
      setError("ログインに失敗しました。メール/パスワードをご確認ください。");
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
          ログイン
        </h1>
        <p className="mt-1 text-sm text-[#6B7280]">
          ULKA を使うにはログインが必要です。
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
              placeholder="********"
              autoComplete="current-password"
            />

            <div className="mt-2 text-right">
              <a
                href={forgotPasswordHref}
                className="text-xs text-[#007AFF] hover:underline"
              >
                パスワードを忘れた場合
              </a>
            </div>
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
            {loading ? "処理中..." : "ログイン"}
          </button>

          <div className="text-sm text-[#6B7280]">
            アカウントがない場合は{" "}
            <a href={signupHref} className="text-[#007AFF] hover:underline">
              新規登録
            </a>
          </div>
        </div>
      </form>
    </div>
  );
}
