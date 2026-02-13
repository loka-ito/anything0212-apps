"use client";

import { useMemo, useState } from "react";

function readTokenFromQuery() {
  if (typeof window === "undefined") return "";
  try {
    const sp = new URLSearchParams(window.location.search || "");
    return String(sp.get("token") || "").trim();
  } catch {
    return "";
  }
}

export default function ResetPasswordPage() {
  const token = useMemo(() => readTokenFromQuery(), []);
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError("再設定トークンが無効です。");
      return;
    }

    if (password.trim().length < 8) {
      setError("新しいパスワードは8文字以上にしてください。");
      return;
    }

    if (password !== password2) {
      setError("確認用パスワードが一致しません。");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/account/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          newPassword: password,
        }),
      });

      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success) {
        setError(body?.error?.message || "パスワード再設定に失敗しました。");
        setLoading(false);
        return;
      }

      setDone(true);
    } catch (e2) {
      console.error("reset-password page: request failed", e2);
      setError("パスワード再設定に失敗しました。");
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
          パスワード再設定
        </h1>
        <p className="mt-1 text-sm text-[#6B7280]">
          新しいパスワードを入力してください。
        </p>

        <div className="mt-5 space-y-4">
          <div>
            <label className="block text-xs text-[#6B7280]">
              新しいパスワード
            </label>
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              className="mt-1 w-full border border-[#D2D2D7] rounded-lg px-3 py-2 text-sm bg-white"
              placeholder="8文字以上"
              autoComplete="new-password"
              disabled={done}
            />
          </div>

          <div>
            <label className="block text-xs text-[#6B7280]">
              新しいパスワード（確認）
            </label>
            <input
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
              type="password"
              className="mt-1 w-full border border-[#D2D2D7] rounded-lg px-3 py-2 text-sm bg-white"
              placeholder="もう一度入力"
              autoComplete="new-password"
              disabled={done}
            />
          </div>

          {error ? (
            <div className="text-sm text-[#991B1B] bg-[#FEE2E2] border border-[#FCA5A5] px-3 py-2 rounded-lg">
              {error}
            </div>
          ) : null}

          {done ? (
            <div className="text-sm text-[#065F46] bg-[#D1FAE5] border border-[#6EE7B7] px-3 py-2 rounded-lg">
              パスワードを再設定しました。ログインしてください。
            </div>
          ) : null}

          <button
            type="submit"
            disabled={loading || done}
            className="w-full rounded-lg bg-[#007AFF] text-white text-sm py-2 hover:bg-[#006BE6] disabled:opacity-60"
          >
            {loading ? "処理中..." : "パスワードを更新"}
          </button>

          <div className="text-sm text-[#6B7280]">
            <a
              href="/account/signin"
              className="text-[#007AFF] hover:underline"
            >
              ログイン画面へ
            </a>
          </div>
        </div>
      </form>
    </div>
  );
}
