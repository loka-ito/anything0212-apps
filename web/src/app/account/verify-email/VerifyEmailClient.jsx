"use client";

import { useEffect, useMemo, useState } from "react";

function readParam(name) {
  if (typeof window === "undefined") return null;
  try {
    const sp = new URLSearchParams(window.location.search);
    return sp.get(name);
  } catch {
    return null;
  }
}

function safeReplace(href) {
  if (typeof window === "undefined") return;
  try {
    window.location.replace(href);
  } catch {
    window.location.href = href;
  }
}

function buildErrorRedirect(code) {
  const c = String(code || "");
  if (c === "MISSING_TOKEN") return "/account/verify?error=missing_token";
  if (c === "INVALID_TOKEN") return "/account/verify?error=invalid_or_expired";
  if (c === "EXPIRED_TOKEN") return "/account/verify?error=invalid_or_expired";
  if (c === "USER_NOT_FOUND") return "/account/verify?error=invalid_or_expired";
  return "/account/verify?error=server_error";
}

export default function VerifyEmailClient() {
  const [status, setStatus] = useState("verifying"); // verifying | success | error
  const [errorCode, setErrorCode] = useState(null);

  const title = useMemo(() => {
    if (status === "success") return "認証完了";
    if (status === "error") return "認証に失敗しました";
    return "メール認証中...";
  }, [status]);

  const subtitle = useMemo(() => {
    if (status === "success") return "画面を切り替えています...";
    if (status === "error") return "ページを移動します...";
    return "しばらくお待ちください";
  }, [status]);

  const errorLabel = useMemo(() => {
    if (!errorCode) return null;
    return `(${String(errorCode)})`;
  }, [errorCode]);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      const tokenRaw = readParam("token");
      const token = tokenRaw ? String(tokenRaw).trim() : "";

      if (!token) {
        safeReplace("/account/verify?error=missing_token");
        return;
      }

      try {
        const res = await fetch("/api/account/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });

        const body = await res.json().catch(() => null);
        const ok = Boolean(res.ok && body && body.success);

        if (!ok) {
          const code = body?.error?.code
            ? String(body.error.code)
            : "SERVER_ERROR";
          const message = body?.error?.message
            ? String(body.error.message)
            : "認証に失敗しました";

          console.error("POST /api/account/verify-email failed", {
            status: res.status,
            code,
            message,
          });

          if (!cancelled) {
            setErrorCode(code);
            setStatus("error");
          }

          const next = buildErrorRedirect(code);
          setTimeout(() => {
            if (!cancelled) safeReplace(next);
          }, 500);

          return;
        }

        const redirectTo = body.redirectTo
          ? String(body.redirectTo)
          : "/account/signin?verified=1";

        if (!cancelled) {
          setStatus("success");
        }

        setTimeout(() => {
          if (!cancelled) safeReplace(redirectTo);
        }, 500);
      } catch (e) {
        console.error("verify-email request failed", e);
        if (!cancelled) {
          setErrorCode("NETWORK_ERROR");
          setStatus("error");
        }
        setTimeout(() => {
          if (!cancelled) safeReplace("/account/verify?error=server_error");
        }, 500);
      }
    };

    run();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#F5F5F7] p-6 font-inter">
      <div className="w-full max-w-md bg-white border border-[#D2D2D7] rounded-[18px] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-[#111827]">
          {title}
        </h1>
        <p className="mt-2 text-sm text-[#6B7280]">{subtitle}</p>
        {status === "error" && errorLabel ? (
          <div className="mt-4 text-xs text-[#9CA3AF]">{errorLabel}</div>
        ) : null}
      </div>
    </div>
  );
}
