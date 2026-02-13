"use client";

import { useEffect, useRef } from "react";

const FALLBACK_HEADER_HEIGHT_PX = 56; // h-14 相当

export function HeaderBar({
  title,
  subtitle,
  breadcrumbs,
  children = null,
  className = "",
  contentClassName = "",
  paddingClassName = "px-4 sm:px-6 lg:px-10",
}) {
  const headerRef = useRef(null);

  // Keep a CSS variable in sync with the real header height.
  // Pages can use: height: calc(100vh - var(--header-height)).
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;

    const root = document.documentElement;

    const setVar = () => {
      const rect = el.getBoundingClientRect();
      const measured = Math.ceil(rect?.height || 0);
      // ✅ 事故防止：なぜか min-h が効かず小さく計測されても、最低 56px を保証
      const next = Math.max(FALLBACK_HEADER_HEIGHT_PX, measured);
      root.style.setProperty("--header-height", `${next}px`);
    };

    // 初期値（最初のレイアウト用）
    root.style.setProperty("--header-height", `${FALLBACK_HEADER_HEIGHT_PX}px`);

    // 実測で上書き
    setVar();

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => setVar());
      ro.observe(el);
    }

    window.addEventListener("resize", setVar);
    return () => {
      window.removeEventListener("resize", setVar);
      if (ro) ro.disconnect();
    };
  }, []);

  const crumbs = Array.isArray(breadcrumbs)
    ? breadcrumbs
    : subtitle
      ? [subtitle, title]
      : [title];

  const normalizedCrumbs = crumbs
    .filter(Boolean)
    .map((c) => {
      if (typeof c === "string") return { label: c, href: null };
      if (c && typeof c === "object") {
        return {
          label: String(c.label || ""),
          href: c.href ? String(c.href) : null,
        };
      }
      return { label: "", href: null };
    })
    .filter((c) => c.label);

  // Product rule: never render "ホーム" in header breadcrumbs.
  const visibleCrumbs = normalizedCrumbs.filter((c, idx) => {
    if (idx !== 0) return true;
    return c.label !== "ホーム";
  });

  const finalCrumbs =
    visibleCrumbs.length > 0 ? visibleCrumbs : normalizedCrumbs;
  const lastIndex = finalCrumbs.length - 1;

  return (
    <header
      ref={headerRef}
      // ✅ Tailwind の min-h-14 が本番で効かないケースでも高さを保証するため inline で固定
      style={{ minHeight: `${FALLBACK_HEADER_HEIGHT_PX}px` }}
      className={`bg-white border-b border-l border-solid border-[#F5F5F7] sticky top-0 z-40 ${paddingClassName} ${className}`}
    >
      <div className={`w-full ${contentClassName}`}>
        {children ? (
          children
        ) : (
          <nav
            aria-label="パンくず"
            className="min-h-[56px] flex items-center gap-2 text-sm"
          >
            {finalCrumbs.map((c, idx) => {
              const isLast = idx === lastIndex;
              const labelClass = isLast
                ? "text-[#1D1D1F] font-bold"
                : "text-[#86868B]";
              const key = `${c.label}-${idx}`;
              const linkClassName = `${labelClass} hover:underline`;

              const labelNode =
                c.href && !isLast ? (
                  <a href={c.href} className={linkClassName}>
                    {c.label}
                  </a>
                ) : (
                  <span className={labelClass}>{c.label}</span>
                );

              return (
                <div key={key} className="flex items-center gap-2">
                  {idx > 0 ? (
                    <ChevronRight className="w-3 h-3 text-[#86868B]" />
                  ) : null}
                  {labelNode}
                </div>
              );
            })}
          </nav>
        )}
      </div>
    </header>
  );
}

function ChevronRight({ className = "" }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path
        fillRule="evenodd"
        d="M7.22 4.47a.75.75 0 0 1 1.06 0l5 5a.75.75 0 0 1 0 1.06l-5 5a.75.75 0 1 1-1.06-1.06L11.69 10 7.22 5.53a.75.75 0 0 1 0-1.06Z"
        clipRule="evenodd"
      />
    </svg>
  );
}
