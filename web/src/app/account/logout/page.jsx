"use client";

import { useEffect, useState } from "react";
import useAuth from "@/utils/useAuth";

export default function LogoutPage() {
  const { signOut } = useAuth();
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;
    Promise.resolve()
      .then(() =>
        signOut({
          callbackUrl: "/account/signin",
          redirect: true,
        }),
      )
      .catch((e) => {
        console.error(e);
        if (mounted) setError("ログアウトに失敗しました");
      });
    return () => {
      mounted = false;
    };
  }, [signOut]);

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#F5F5F7] p-6 font-inter">
      <div className="w-full max-w-md bg-white border border-[#D2D2D7] rounded-[18px] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-[#111827]">
          ログアウト
        </h1>
        <p className="mt-1 text-sm text-[#6B7280]">処理中...</p>
        {error ? (
          <div className="mt-3 text-sm text-[#991B1B] bg-[#FEE2E2] border border-[#FCA5A5] px-3 py-2 rounded-lg">
            {error}
          </div>
        ) : null}
      </div>
    </div>
  );
}
