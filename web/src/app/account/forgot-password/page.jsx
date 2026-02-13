"use client";

import { useMemo, useState } from "react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const signinHref = useMemo(() => "/account/signin", []);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const em = String(email || "").trim();
    if (!em) {
      setError("メールアドレスを入力してください。");
      return;
    }

    setLoading(true);
    try {
      await fetch("/api/account/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: em }),
      });
      setNotice(
        "パスワード再設定メールを送信しました。届かない場合は迷惑メールもご確認ください。",
      );
    } catch (e2) {
      console.error("forgot-password page: request failed", e2);
      setError("送信に失敗しました。時間をおいて再度お試しください。");
    } finally {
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
          パスワードを忘れた場合
        </h1>
        <p className="mt-1 text-sm text-[#6B7280]">
          登録メールアドレス宛に、再設定リンクを送信します。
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

          {error ? (
            <div className="text-sm text-[#991B1B] bg-[#FEE2E2] border border-[#FCA5A5] px-3 py-2 rounded-lg">
              {error}
            </div>
          ) : null}

          {notice ? (
            <div className="text-sm text-[#065F46] bg-[#D1FAE5] border border-[#6EE7B7] px-3 py-2 rounded-lg">
              {notice}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#007AFF] text-white text-sm py-2 hover:bg-[#006BE6] disabled:opacity-60"
          >
            {loading ? "送信中..." : "再設定メールを送信"}
          </button>

          <div className="text-sm text-[#6B7280]">
            <a href={signinHref} className="text-[#007AFF] hover:underline">
              ログイン画面に戻る
            </a>
          </div>
        </div>
      </form>
    </div>
  );
}
