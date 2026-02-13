"use client";

import { HeaderBar } from "@/components/HeaderBar";

const BREADCRUMB_LABELS = {
  "/admin/runs": "Runs",
  "/admin/workspaces": "ワークスペース",
  "/admin/credits/adjust": "クレジット",
  "/admin/purge": "Purge",
};

export default function AdminAppleShell({
  title,
  subtitle = "",
  activePath = "",
  children,
}) {
  const currentLabel = BREADCRUMB_LABELS[activePath] || title || "管理者";

  return (
    <div className="min-h-screen bg-[#F9FAFB]">
      <HeaderBar
        breadcrumbs={[
          { label: "管理者", href: "/admin/runs" },
          { label: currentLabel },
        ]}
      />

      <div className="px-3 pb-6 pt-4 sm:px-6 lg:px-10">
        {subtitle ? (
          <div className="mb-3 text-sm text-[#6B7280]">{subtitle}</div>
        ) : null}
        {children}
      </div>
    </div>
  );
}
