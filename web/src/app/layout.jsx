"use client";

import { useEffect, useMemo, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import apiFetch, { setStoredWorkspaceId } from "@/utils/apiFetch";
import { Toaster } from "sonner";
import AppShell from "@/components/AppShell";

const DEV_ORIGIN_KEY = "create.lastAppOrigin";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      cacheTime: 1000 * 60 * 30, // 30 minutes
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function useCurrentPathname() {
  const [pathname, setPathname] = useState(() => {
    if (typeof window === "undefined") return "/";
    return window.location.pathname || "/";
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handle = () => {
      setPathname(window.location.pathname || "/");
    };

    window.addEventListener("popstate", handle);
    window.addEventListener("ulka:navigate", handle);

    return () => {
      window.removeEventListener("popstate", handle);
      window.removeEventListener("ulka:navigate", handle);
    };
  }, []);

  return pathname;
}

function isStandaloneAccountPath(pathname) {
  const p = String(pathname || "");
  return (
    p.startsWith("/account/signin") ||
    p.startsWith("/account/signup") ||
    p.startsWith("/account/forgot-password") ||
    p.startsWith("/account/reset-password") ||
    p.startsWith("/account/verify") ||
    p.startsWith("/account/verify-email") ||
    p.startsWith("/account/logout")
  );
}

function ShellGate({ children }) {
  const pathname = useCurrentPathname();

  const hideSidebar = useMemo(() => {
    if (!pathname) return false;
    return (
      isStandaloneAccountPath(pathname) ||
      pathname.startsWith("/invite/") ||
      pathname.startsWith("/share/") ||
      pathname.startsWith("/lp")
    );
  }, [pathname]);

  if (hideSidebar) {
    return children;
  }

  return <AppShell>{children}</AppShell>;
}

function WorkspaceBootstrap({ children }) {
  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      try {
        if (typeof window === "undefined") return;

        // Avoid calling /api/workspaces on auth pages.
        // These pages should work even when the API is temporarily unavailable,
        // and they are typically accessed while unauthenticated.
        const path = window.location?.pathname || "/";
        if (isStandaloneAccountPath(path) || path.startsWith("/invite/")) {
          return;
        }

        const existing = window.localStorage.getItem("ulka.workspaceId");
        if (existing) return;

        const res = await apiFetch("/api/workspaces");
        if (!res.ok) return;

        const json = await res.json().catch(() => null);
        if (cancelled) return;

        const wid = json?.data?.currentWorkspaceId;
        if (wid) {
          setStoredWorkspaceId(wid);
        }
      } catch (e) {
        console.error("[WorkspaceBootstrap] failed", e);
      }
    };

    run();

    return () => {
      cancelled = true;
    };
  }, []);

  return children;
}

function BuildPreviewGate({ children }) {
  const [state, setState] = useState({
    checked: false,
    isBuildPreview: false,
    redirectTarget: null,
  });

  useEffect(() => {
    try {
      const host = window.location.hostname || "";
      const isBuildPreview =
        host === "anything.com" || host.endsWith(".anything.com");

      if (!isBuildPreview) {
        // On dev server / published domain, remember this origin so build preview can jump here.
        window.localStorage.setItem(DEV_ORIGIN_KEY, window.location.origin);
        setState({
          checked: true,
          isBuildPreview: false,
          redirectTarget: null,
        });
        return;
      }

      const savedOrigin = window.localStorage.getItem(DEV_ORIGIN_KEY);

      // In Anything's build preview, the app may be mounted under /build/<id>/... .
      // Strip that prefix so we can redirect to the real app routes on createdevserver/published.
      let path = window.location.pathname || "/";
      if (path.startsWith("/build/")) {
        const parts = path.split("/").filter(Boolean); // ["build", "<id>", ...route]
        const rest = parts.slice(2);
        path = `/${rest.join("/")}`;
        if (path === "/") {
          path = "/";
        }
      }

      const redirectTarget = savedOrigin
        ? `${savedOrigin}${path}${window.location.search}${window.location.hash}`
        : null;

      setState({ checked: true, isBuildPreview: true, redirectTarget });

      // Build preview can't reliably call backend routes (CORS / wrong-origin).
      // If we know the dev/published origin, always redirect there.
      if (redirectTarget) {
        window.location.replace(redirectTarget);
      }
    } catch (e) {
      console.error("[BuildPreviewGate] failed", e);
      setState({ checked: true, isBuildPreview: false, redirectTarget: null });
    }
  }, []);

  if (!state.checked) {
    return (
      <div className="min-h-screen bg-[#F2F2F7] font-inter flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-[#D2D2D7] bg-white p-5 text-sm text-[#6E6E73] shadow-[0_10px_30px_rgba(0,0,0,0.08)]">
          読み込み中...
        </div>
      </div>
    );
  }

  if (state.isBuildPreview) {
    return (
      <div className="min-h-screen bg-[#F2F2F7] font-inter flex items-center justify-center p-6">
        <div className="w-full max-w-[760px] rounded-2xl border border-[#D2D2D7] bg-white p-6 shadow-[0_16px_40px_rgba(0,0,0,0.12)]">
          <div className="text-[18px] font-semibold text-[#1D1D1F]">
            Build preview ではデータ取得が制限されます
          </div>
          <div className="mt-2 text-sm leading-6 text-[#3C3C43]">
            この画面（anything.com/build）は、API（/api/*）が別オリジン扱いになりやすく、
            CORS や 404 でブロックされることがあります。
            <br />
            動作確認は
            createdevserver.com（または公開ドメイン）側で行ってください。
          </div>

          {state.redirectTarget ? (
            <div className="mt-4 text-sm text-[#6E6E73]">
              別タブで自動的に開き直します…（もし遷移しない場合は下のボタンを押してください）
            </div>
          ) : (
            <div className="mt-4 text-sm text-[#6E6E73]">
              まだ開発サーバーのURLを記録できていません。先に createdevserver
              側のプレビューを一度開いてから、 もう一度この build preview
              を開いてください。
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {state.redirectTarget ? (
              <a
                href={state.redirectTarget}
                className="inline-flex h-9 items-center rounded-[10px] bg-[#007AFF] px-4 text-sm font-medium text-white hover:bg-[#006BE6]"
              >
                アプリを開く
              </a>
            ) : null}
            <a
              href="/"
              className="inline-flex h-9 items-center rounded-[10px] border border-[#D2D2D7] bg-white px-4 text-sm text-[#3C3C43] hover:bg-[#F5F5F7]"
            >
              このまま戻る
            </a>
          </div>
        </div>
      </div>
    );
  }

  return <WorkspaceBootstrap>{children}</WorkspaceBootstrap>;
}

export default function RootLayout({ children }) {
  useEffect(() => {
    // Default/fallback; HeaderBar will keep this in sync with the real height.
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const existing = root.style.getPropertyValue("--header-height");
    if (!existing) {
      root.style.setProperty("--header-height", "64px");
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <Toaster />
      <BuildPreviewGate>
        <ShellGate>{children}</ShellGate>
      </BuildPreviewGate>
    </QueryClientProvider>
  );
}
