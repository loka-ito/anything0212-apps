"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Sidebar } from "@/components/Sidebar/Sidebar";
import useSidebarPinnedState from "@/hooks/useSidebarPinnedState";

// Left pane overlay controller (used to block interactions behind right Drawer)
const LeftPaneBlockContext = createContext({
  isBlocked: false,
  setBlocked: () => {},
});

export function useLeftPaneBlocker() {
  return useContext(LeftPaneBlockContext);
}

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

    // Back/forward
    window.addEventListener("popstate", handle);
    // In-app navigation helper (Sidebar)
    window.addEventListener("ulka:navigate", handle);

    return () => {
      window.removeEventListener("popstate", handle);
      window.removeEventListener("ulka:navigate", handle);
    };
  }, []);

  return pathname;
}

function getActivePageFromPath(pathname) {
  const path = pathname || "/";

  if (path === "/" || path.startsWith("/sources")) {
    return "sources";
  }

  if (path.startsWith("/contents")) return "contents";
  if (path.startsWith("/creators")) return "creators";
  if (path.startsWith("/lists")) return "lists";
  if (path.startsWith("/source-log")) return "source-log";

  if (path === "/settings") return "settings";
  if (path.startsWith("/settings/members")) return "settings-members";
  if (path.startsWith("/settings/billing")) return "settings-billing";
  if (path.startsWith("/settings/workspace")) return "settings-workspace";
  if (path.startsWith("/settings")) return "settings";
  if (path.startsWith("/account/notifications")) return "account-notifications";
  if (path.startsWith("/account/security")) return "account-security";

  if (path.startsWith("/admin/runs")) return "admin-runs";
  if (path.startsWith("/admin/workspaces")) return "admin-workspaces";
  if (path.startsWith("/admin/credits")) return "admin-credits";
  if (path.startsWith("/admin/purge")) return "admin-purge";
  if (path.startsWith("/admin")) return "admin-runs";

  return "sources";
}

export default function AppShell({ children }) {
  const pathname = useCurrentPathname();
  const [isSidebarPinned, setIsSidebarPinned] = useSidebarPinnedState();

  const [isLeftPaneBlocked, setIsLeftPaneBlocked] = useState(false);

  const leftPaneBlockValue = useMemo(
    () => ({ isBlocked: isLeftPaneBlocked, setBlocked: setIsLeftPaneBlocked }),
    [isLeftPaneBlocked],
  );

  const activePage = useMemo(() => getActivePageFromPath(pathname), [pathname]);

  // Sidebar is fixed-only (doesn't take layout space), so main uses padding-left.
  // Mobile: no left padding so the content can use the full width.
  const mainPadClass = isSidebarPinned ? "md:pl-[260px]" : "md:pl-[56px]";

  return (
    <LeftPaneBlockContext.Provider value={leftPaneBlockValue}>
      <div className="min-h-screen bg-[#F9FAFB] font-inter">
        <Sidebar
          isPinned={isSidebarPinned}
          onPinChange={setIsSidebarPinned}
          activePage={activePage}
        />

        {/* Left-side overlay: blocks all interactions EXCEPT the right Drawer.
            - Must NOT close on click
            - Must absorb pointer + scroll/touch inputs
            - Must sit below the Drawer (Drawer uses z-[200]) but above left UI */}
        {isLeftPaneBlocked ? (
          <div
            className="fixed inset-0 z-[120] bg-black/30 pointer-events-auto"
            aria-hidden="true"
            style={{ touchAction: "none" }}
            onWheel={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onTouchMove={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          />
        ) : null}

        <div className={mainPadClass}>{children}</div>
      </div>
    </LeftPaneBlockContext.Provider>
  );
}
