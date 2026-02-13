import { useCallback, useEffect, useMemo, useState } from "react";

// Lightweight navigation helpers for this app.
// - Keeps behavior compatible with the existing codebase (history + popstate)
// - Emits `ulka:navigate` so layout/AppShell listeners can react.

function getLocationParts() {
  if (typeof window === "undefined") {
    return { pathname: "/", search: "", hash: "" };
  }
  return {
    pathname: window.location.pathname || "/",
    search: window.location.search || "",
    hash: window.location.hash || "",
  };
}

function normalizeToRelativeUrl(href) {
  if (typeof window === "undefined") return "/";
  if (!href) return window.location.pathname + (window.location.search || "");

  // Support passing just query string like "?a=1"
  if (href.startsWith("?")) {
    return `${window.location.pathname}${href}`;
  }

  // Support passing hash only
  if (href.startsWith("#")) {
    return `${window.location.pathname}${window.location.search || ""}${href}`;
  }

  // Absolute or relative path
  try {
    const url = new URL(href, window.location.origin);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return href;
  }
}

function emitNavigate() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("ulka:navigate"));
}

export function useSearchParams() {
  const [search, setSearch] = useState(() => getLocationParts().search);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handle = () => {
      setSearch(window.location.search || "");
    };

    window.addEventListener("popstate", handle);
    window.addEventListener("ulka:navigate", handle);

    return () => {
      window.removeEventListener("popstate", handle);
      window.removeEventListener("ulka:navigate", handle);
    };
  }, []);

  return useMemo(() => {
    try {
      return new URLSearchParams(search || "");
    } catch {
      return new URLSearchParams();
    }
  }, [search]);
}

export function usePathname() {
  const [pathname, setPathname] = useState(() => getLocationParts().pathname);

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

export function useRouter() {
  const push = useCallback((href) => {
    if (typeof window === "undefined") return;
    const next = normalizeToRelativeUrl(href);

    const cur = `${window.location.pathname}${window.location.search || ""}${window.location.hash || ""}`;
    if (next === cur) return;

    window.history.pushState(null, "", next);
    emitNavigate();
  }, []);

  const replace = useCallback((href) => {
    if (typeof window === "undefined") return;
    const next = normalizeToRelativeUrl(href);
    window.history.replaceState(null, "", next);
    emitNavigate();
  }, []);

  return { push, replace };
}
