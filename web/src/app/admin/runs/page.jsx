"use client";

import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
import { showPromptDialog } from "@/utils/showConfirmDialog";
import localizeErrorMessageJa from "@/utils/localizeErrorMessageJa";
import AdminAppleShell from "@/app/admin/_components/AdminAppleShell";
import AdminDataTable from "@/app/admin/_components/AdminDataTable";

function safeNumber(value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

function formatCreditsAbs(value) {
  const n = safeNumber(value);
  if (n === null) return "—";
  const abs = Math.abs(n);
  try {
    return abs.toLocaleString(undefined, { maximumFractionDigits: 6 });
  } catch {
    return String(abs);
  }
}

function formatMaybeDate(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return "—";
  }
}

function statusBadge(statusRaw) {
  const s = String(statusRaw || "").toLowerCase();
  if (s === "failed") {
    return {
      label: "FAILED",
      cls: "bg-red-50 text-red-700 border border-red-200",
    };
  }
  if (s === "saved_with_warnings") {
    return {
      label: "WARN",
      cls: "bg-amber-50 text-amber-800 border border-amber-200",
    };
  }
  if (s === "saving") {
    return {
      label: "SAVING",
      cls: "bg-[#F3F4F6] text-[#374151] border border-[#E5E7EB]",
    };
  }
  if (s === "running") {
    return {
      label: "RUNNING",
      cls: "bg-[#F3F4F6] text-[#374151] border border-[#E5E7EB]",
    };
  }
  if (s === "saved") {
    return {
      label: "SAVED",
      cls: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    };
  }
  return {
    label: s ? s.toUpperCase() : "UNKNOWN",
    cls: "bg-[#F3F4F6] text-[#374151] border border-[#E5E7EB]",
  };
}

export default function AdminRunsPage() {
  const queryClient = useQueryClient();

  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const pageSize = 50;

  const queryKey = useMemo(
    () => ["admin-runs", { status, q, page, pageSize }],
    [status, q, page, pageSize],
  );

  const runsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("status", status);
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      if (q) params.set("q", q);

      const url = `/api/admin/runs?${params.toString()}`;
      const res = await apiFetch(url);

      if (res.status === 401) {
        return { authStatus: 401 };
      }
      if (res.status === 403) {
        return { authStatus: 403 };
      }
      if (!res.ok) {
        const body = await res.clone().json().catch(() => null);
        const bodyText = body ? "" : await res.text().catch(() => "");
        const msg =
          body?.error?.message ||
          body?.message ||
          bodyText ||
          `Failed to load /api/admin/runs: [${res.status}] ${res.statusText}`;
        throw new Error(
          localizeErrorMessageJa(msg, { fallbackGeneric: true }) ||
            "実行履歴の取得に失敗しました",
        );
      }

      const payload = await res.json();
      return { authStatus: 200, payload };
    },
  });

  const setPlatformMutation = useMutation({
    mutationFn: async ({ runId, platform }) => {
      const res = await apiFetch(`/api/admin/runs/${runId}/set-platform`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform }),
      });

      if (res.status === 401) {
        throw new Error("ログインが必要です");
      }
      if (res.status === 403) {
        throw new Error("権限がありません");
      }
      if (res.status === 409) {
        const body = await res.json().catch(() => null);
        const msg =
          body?.error?.message ||
          body?.message ||
          `409: ${res.statusText || "Conflict"}`;
        throw new Error(
          localizeErrorMessageJa(msg, { fallbackGeneric: true }) ||
            "競合が発生しました",
        );
      }
      if (!res.ok) {
        const body = await res.clone().json().catch(() => null);
        const bodyText = body ? "" : await res.text().catch(() => "");
        const msg =
          body?.error?.message ||
          body?.message ||
          bodyText ||
          `Failed to set platform: [${res.status}] ${res.statusText}`;
        throw new Error(
          localizeErrorMessageJa(msg, { fallbackGeneric: true }) ||
            "Platform の更新に失敗しました",
        );
      }

      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-runs"] });
    },
  });

  const authStatus = runsQuery.data?.authStatus;
  const payload = runsQuery.data?.payload;

  const items = payload?.data?.items || [];
  const total = Number(payload?.data?.total || 0);
  const totalPages = Math.max(Math.ceil(total / pageSize), 1);

  const canPrev = page > 1;
  const canNext = page < totalPages;

  const handleSubmit = useCallback(
    (e) => {
      e.preventDefault();
      setPage(1);
    },
    [setPage],
  );

  const handleSetPlatform = useCallback(
    async (runId) => {
      const next = await showPromptDialog({
        title: "Platformを補正",
        message: "platform を入力してください（instagram / tiktok / youtube / x）",
        placeholder: "instagram",
        confirmLabel: "保存",
        cancelLabel: "キャンセル",
      });
      const nextPlatform = String(next || "")
        .trim()
        .toLowerCase();
      if (!nextPlatform) return;

      setPlatformMutation.mutate({ runId, platform: nextPlatform });
    },
    [setPlatformMutation],
  );

  const runColumns = useMemo(
    () => [
      { key: "runId", label: "Run", width: 90, numeric: true },
      { key: "status", label: "Status", width: 140 },
      { key: "createdAtSort", label: "Created", width: 180 },
      { key: "workspaceLabel", label: "Workspace", width: 220 },
      { key: "platform", label: "Platform", width: 130 },
      { key: "errorMessage", label: "Error", width: 300 },
      { key: "searchQuery", label: "Query", width: 280 },
      {
        key: "postsBillableCount",
        label: "Posts billable",
        width: 140,
        numeric: true,
      },
      {
        key: "creatorsBillableCount",
        label: "Creators billable",
        width: 160,
        numeric: true,
      },
      {
        key: "creditsConsumedAbs",
        label: "Credits consumed",
        width: 160,
        numeric: true,
      },
      { key: "billedAtSort", label: "Billed at", width: 180 },
      { key: "pricingVersion", label: "Pricing version", width: 150 },
      { key: "apifyRunId", label: "Apify run", width: 180 },
      { key: "actions", label: "Actions", width: 150, sortable: false },
    ],
    [],
  );

  const tableRows = useMemo(
    () =>
      items.map((r) => {
        const runId = safeNumber(r?.runId);
        const wid = r?.workspaceId;
        const wname = r?.workspaceName || "";
        const creditsConsumed = safeNumber(r?.creditsConsumed);
        const createdAtSort = r?.createdAt
          ? Number(new Date(r.createdAt).getTime()) || 0
          : 0;
        const billedAtSort = r?.billedAt
          ? Number(new Date(r.billedAt).getTime()) || 0
          : 0;

        return {
          raw: r,
          status: r?.status || "",
          platform: r?.platform || "—",
          runId: runId ?? 0,
          workspaceLabel: wname
            ? `${String(wid)} / ${wname}`
            : String(wid || ""),
          postsBillableCount: safeNumber(r?.postsBillableCount),
          creatorsBillableCount: safeNumber(r?.creatorsBillableCount),
          creditsConsumedAbs:
            creditsConsumed === null ? null : Math.abs(creditsConsumed),
          billedAtSort,
          billedAtLabel: formatMaybeDate(r?.billedAt),
          pricingVersion: r?.pricingVersion || "—",
          apifyRunId: r?.apifyRunId || "—",
          searchQuery: r?.searchQuery || "—",
          errorMessage: r?.errorMessage || "—",
          createdAtSort,
          createdAtLabel: formatMaybeDate(r?.createdAt),
        };
      }),
    [items],
  );

  const renderRunCell = useCallback(
    (row, column) => {
      const key = column?.key;

      if (key === "status") {
        if (!row.status) return "—";
        const badge = statusBadge(row.status);
        return (
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
            title={String(row.status)}
          >
            {badge.label}
          </span>
        );
      }
      if (key === "runId") {
        return <span className="font-mono text-xs">{String(row.runId)}</span>;
      }
      if (key === "creditsConsumedAbs") {
        return (
          <span className="font-mono text-xs">
            {formatCreditsAbs(row.creditsConsumedAbs)}
          </span>
        );
      }
      if (key === "billedAtSort") {
        return (
          <span className="text-xs text-[#6B7280]">{row.billedAtLabel}</span>
        );
      }
      if (key === "createdAtSort") {
        return (
          <span className="text-xs text-[#6B7280]">{row.createdAtLabel}</span>
        );
      }
      if (key === "searchQuery") {
        return (
          <span
            className="block max-w-[260px] truncate"
            title={row.searchQuery}
          >
            {row.searchQuery}
          </span>
        );
      }
      if (key === "errorMessage") {
        return (
          <span
            className="block max-w-[280px] truncate text-[#991B1B]"
            title={row.errorMessage}
          >
            {row.errorMessage}
          </span>
        );
      }
      if (key === "actions") {
        const runId = row?.raw?.runId;
        const canSetPlatform = !row?.raw?.pricingVersion;
        const setPlatformDisabled =
          setPlatformMutation.isPending || !canSetPlatform;

        return (
          <button
            type="button"
            onClick={() => handleSetPlatform(runId)}
            disabled={setPlatformDisabled}
            className={`rounded-xl border px-3 py-2 text-xs ${
              setPlatformDisabled
                ? "border-[#E5E7EB] bg-[#F3F4F6] text-[#9CA3AF]"
                : "border-[#D1D5DB] bg-white text-[#111827] hover:bg-[#F8FAFC]"
            }`}
            title={
              canSetPlatform
                ? "pricing_version が未確定の run のみ platform を補正できます"
                : "課金確定済み（pricing_versionあり）の run は補正できません"
            }
          >
            {canSetPlatform ? "Set platform" : "Locked"}
          </button>
        );
      }

      const value = row?.[key];
      if (value === null || value === undefined || value === "") return "—";
      return String(value);
    },
    [handleSetPlatform, setPlatformMutation.isPending],
  );

  if (runsQuery.isLoading) {
    return (
      <AdminAppleShell
        title="Runs"
        subtitle="Loading..."
        activePath="/admin/runs"
      />
    );
  }

  if (authStatus === 401) {
    return (
      <AdminAppleShell
        title="Runs"
        subtitle="ログインが必要です"
        activePath="/admin/runs"
      >
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_8px_24px_rgba(17,24,39,0.06)]">
          <div className="mb-3 text-sm text-[#374151]">
            ログインが必要です。
          </div>
          <a
            href="/account/signin?callbackUrl=/admin/runs"
            className="inline-flex items-center rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8]"
          >
            サインイン
          </a>
        </div>
      </AdminAppleShell>
    );
  }

  if (authStatus === 403) {
    return (
      <AdminAppleShell
        title="Runs"
        subtitle="権限エラー"
        activePath="/admin/runs"
      >
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_8px_24px_rgba(17,24,39,0.06)]">
          <div className="mb-2 text-sm font-semibold text-[#111827]">
            権限がありません
          </div>
          <div className="text-sm text-[#374151]">
            このページはプロダクト管理者のみ利用できます。
          </div>
        </div>
      </AdminAppleShell>
    );
  }

  const errorMessage = runsQuery.error
    ? runsQuery.error?.message || "読み込みに失敗しました"
    : null;

  return (
    <AdminAppleShell title="Runs" activePath="/admin/runs">
      <div className="flex h-[calc(100dvh-var(--header-height,56px)-40px)] min-h-[540px] flex-col">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3 shadow-[0_8px_24px_rgba(17,24,39,0.06)] sm:p-4">
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="rounded-xl border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] outline-none transition focus:border-[#93C5FD] focus:ring-2 focus:ring-[#DBEAFE]"
            >
              <option value="all">all</option>
              <option value="failed">failed</option>
              <option value="running">running</option>
              <option value="saving">saving</option>
              <option value="saved">saved</option>
              <option value="saved_with_warnings">saved_with_warnings</option>
              <option value="blocked">blocked</option>
            </select>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search (runId or apify_run_id or query)"
              className="flex-1 rounded-xl border border-[#D1D5DB] bg-white px-3 py-2 text-sm outline-none transition focus:border-[#93C5FD] focus:ring-2 focus:ring-[#DBEAFE]"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8]"
            >
              Search
            </button>
          </form>

          {errorMessage ? (
            <div className="mt-3 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-sm text-[#991B1B]">
              {errorMessage}
            </div>
          ) : null}
          {setPlatformMutation.isError ? (
            <div className="mt-3 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-sm text-[#991B1B]">
              {setPlatformMutation.error?.message ||
                "Platform の更新に失敗しました"}
            </div>
          ) : null}
        </div>

        {!errorMessage ? (
          <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
            <div className="min-h-0 flex-1 overflow-hidden">
              <AdminDataTable
                columns={runColumns}
                rows={tableRows}
                renderCell={renderRunCell}
                getRowKey={(row) => String(row?.runId || row?.raw?.runId || "")}
                emptyText="No runs."
                className="h-full rounded-none border-0"
              />
            </div>

            <div className="flex flex-col items-center justify-between gap-3 border-t border-[#E5E7EB] px-3 py-2 sm:flex-row sm:px-4">
              <div className="text-xs text-[#6B7280]">
                Total: {total} / Page: {page} / {totalPages}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(p - 1, 1))}
                  disabled={!canPrev}
                  className={`rounded-xl border px-3 py-2 text-sm ${
                    canPrev
                      ? "border-[#D1D5DB] bg-white text-[#111827] hover:bg-[#F8FAFC]"
                      : "border-[#E5E7EB] bg-[#F3F4F6] text-[#9CA3AF]"
                  }`}
                >
                  Prev
                </button>
                <button
                  onClick={() => setPage((p) => p + 1)}
                  disabled={!canNext}
                  className={`rounded-xl border px-3 py-2 text-sm ${
                    canNext
                      ? "border-[#D1D5DB] bg-white text-[#111827] hover:bg-[#F8FAFC]"
                      : "border-[#E5E7EB] bg-[#F3F4F6] text-[#9CA3AF]"
                  }`}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-sm text-[#991B1B]">
            {errorMessage}
          </div>
        )}
      </div>
    </AdminAppleShell>
  );
}
