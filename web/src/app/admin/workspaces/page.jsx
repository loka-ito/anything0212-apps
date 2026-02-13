"use client";

import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
import { showConfirmDialog } from "@/utils/showConfirmDialog";
import AdminAppleShell from "@/app/admin/_components/AdminAppleShell";
import AdminDataTable from "@/app/admin/_components/AdminDataTable";

function safeNumber(value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

function formatCredits(value) {
  const n = safeNumber(value);
  if (n === null) return "—";
  try {
    return n.toLocaleString(undefined, { maximumFractionDigits: 6 });
  } catch {
    return String(n);
  }
}

export default function AdminWorkspacesPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState(null);

  const queryClient = useQueryClient();

  const pageSize = 50;

  const queryKey = useMemo(
    () => ["admin-workspaces", { search, page, pageSize }],
    [search, page, pageSize],
  );

  const workspacesQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      if (search) params.set("search", search);

      const url = `/api/admin/workspaces?${params.toString()}`;
      const res = await apiFetch(url);

      if (res.status === 401) {
        return { authStatus: 401 };
      }
      if (res.status === 403) {
        return { authStatus: 403 };
      }
      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        throw new Error(
          `Failed to load /api/admin/workspaces: [${res.status}] ${
            res.statusText
          }${bodyText ? ` ${bodyText}` : ""}`,
        );
      }

      const payload = await res.json();
      return { authStatus: 200, payload };
    },
  });

  const viewerUserIdRaw =
    workspacesQuery.data?.payload?.data?.viewer?.userId ?? null;
  const viewerUserId = viewerUserIdRaw != null ? String(viewerUserIdRaw) : null;

  const setInternalMutation = useMutation({
    mutationFn: async ({ workspaceId }) => {
      setActionError(null);

      const res = await apiFetch(
        `/api/admin/workspaces/${workspaceId}/set-plan`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planCode: "internal" }),
        },
      );

      if (res.status === 401) {
        throw new Error("ログインが必要です。");
      }

      const json = await res.json().catch(() => null);

      if (!res.ok) {
        const msg = json?.error?.message
          ? String(json.error.message)
          : `切替に失敗しました（${res.status}）`;
        throw new Error(msg);
      }

      return json;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
    onError: (e) => {
      console.error(e);
      setActionError(e?.message || "操作に失敗しました");
    },
  });

  const handleSetInternal = useCallback(
    async (workspaceId) => {
      const ok = await showConfirmDialog({
        title: "Internalプランへの切り替え",
        message:
          "このworkspaceを Internal（社内検証用）に切り替えます。\n\n・Stripeは利用しません\n・初期クレジット（100,000）は初回1回のみ付与されます\n\n実行しますか？",
        confirmLabel: "切り替える",
        danger: true,
      });
      if (!ok) return;

      setInternalMutation.mutate({ workspaceId });
    },
    [setInternalMutation],
  );

  const authStatus = workspacesQuery.data?.authStatus;
  const payload = workspacesQuery.data?.payload;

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

  const workspaceColumns = useMemo(
    () => [
      { key: "id", label: "ID", width: 100, numeric: true },
      { key: "name", label: "Name", width: 220 },
      { key: "balance", label: "Balance", width: 160, numeric: true },
      {
        key: "thisMonthUsage",
        label: "This month usage",
        width: 170,
        numeric: true,
      },
      { key: "ownerEmail", label: "Owner email", width: 260 },
      { key: "planLabel", label: "Plan", width: 140 },
      { key: "statusLabel", label: "Status", width: 140 },
      { key: "createdAtSort", label: "Created", width: 180 },
      { key: "actions", label: "Actions", width: 240, sortable: false },
    ],
    [],
  );

  const tableRows = useMemo(
    () =>
      items.map((w) => {
        const id = safeNumber(w?.id) ?? 0;
        const planCode = w?.planCode ? String(w.planCode) : "";
        const createdAtSort = w?.createdAt
          ? Number(new Date(w.createdAt).getTime()) || 0
          : 0;

        return {
          raw: w,
          id,
          name: w?.name || "—",
          balance: safeNumber(w?.balance),
          thisMonthUsage: safeNumber(w?.thisMonthUsage),
          ownerEmail: w?.ownerEmail || "—",
          planLabel: planCode || w?.planName || "—",
          statusLabel: w?.subscriptionStatus || "—",
          createdAtSort,
          createdAtLabel: w?.createdAt
            ? new Date(w.createdAt).toLocaleString()
            : "—",
          isInternal: planCode === "internal",
          viewerIsOwner: w?.viewerIsOwner === true,
        };
      }),
    [items],
  );

  const renderWorkspaceCell = useCallback(
    (row, column) => {
      const key = column?.key;

      if (key === "id") {
        return <span className="font-mono text-xs">{String(row.id)}</span>;
      }
      if (key === "balance") {
        return (
          <span className="font-mono text-xs">
            {formatCredits(row.balance)}
          </span>
        );
      }
      if (key === "thisMonthUsage") {
        return (
          <span className="font-mono text-xs">
            {formatCredits(row.thisMonthUsage)}
          </span>
        );
      }
      if (key === "createdAtSort") {
        return (
          <span className="text-xs text-[#6B7280]">{row.createdAtLabel}</span>
        );
      }
      if (key === "actions") {
        const wid = Number(row.id);
        const isPending =
          setInternalMutation.isPending &&
          Number(setInternalMutation.variables?.workspaceId) === wid;
        const canSetInternal =
          Number.isFinite(wid) &&
          wid > 0 &&
          !row.isInternal &&
          !isPending &&
          row.viewerIsOwner;

        if (row.isInternal) {
          return <div className="text-xs text-[#111827]">Internal</div>;
        }

        if (!row.viewerIsOwner) {
          return (
            <div className="text-[11px] leading-4 text-[#6B7280]">
              このworkspaceのOwnerではないため切替できません
            </div>
          );
        }

        return (
          <>
            <button
              type="button"
              onClick={() => handleSetInternal(wid)}
              disabled={!canSetInternal}
              className={`rounded-xl border px-3 py-2 text-xs whitespace-nowrap ${
                canSetInternal
                  ? "border-[#D1D5DB] bg-white text-[#111827] hover:bg-[#F8FAFC]"
                  : "border-[#E5E7EB] bg-[#F3F4F6] text-[#9CA3AF]"
              }`}
              title={
                canSetInternal
                  ? "このworkspaceをInternal（社内検証用）に切り替えます"
                  : "切替できません"
              }
            >
              {isPending ? "切替中..." : "Internalに切替"}
            </button>
            <div className="mt-1 text-[11px] leading-4 text-[#6B7280]">
              100,000クレジットは初回1回のみ付与
            </div>
          </>
        );
      }

      const value = row?.[key];
      if (value === null || value === undefined || value === "") return "—";
      return String(value);
    },
    [
      handleSetInternal,
      setInternalMutation.isPending,
      setInternalMutation.variables,
    ],
  );

  if (workspacesQuery.isLoading) {
    return (
      <AdminAppleShell
        title="Workspaces"
        subtitle="Loading..."
        activePath="/admin/workspaces"
      />
    );
  }

  if (authStatus === 401) {
    return (
      <AdminAppleShell
        title="Workspaces"
        subtitle="Login required"
        activePath="/admin/workspaces"
      >
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_8px_24px_rgba(17,24,39,0.06)]">
          <div className="mb-3 text-sm text-[#374151]">
            ログインが必要です。
          </div>
          <a
            href="/account/signin?callbackUrl=/admin/workspaces"
            className="inline-flex items-center rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8]"
          >
            Sign in
          </a>
        </div>
      </AdminAppleShell>
    );
  }

  if (authStatus === 403) {
    return (
      <AdminAppleShell
        title="Workspaces"
        subtitle="Forbidden"
        activePath="/admin/workspaces"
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

  const errorMessage = workspacesQuery.error
    ? workspacesQuery.error?.message || "Failed to load"
    : null;

  return (
    <AdminAppleShell title="Workspaces" activePath="/admin/workspaces">
      <div className="flex h-[calc(100dvh-var(--header-height,56px)-40px)] min-h-[540px] flex-col">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3 shadow-[0_8px_24px_rgba(17,24,39,0.06)] sm:p-4">
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search (name or id)"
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
          {actionError ? (
            <div className="mt-3 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-sm text-[#991B1B]">
              {actionError}
            </div>
          ) : null}
          {!viewerUserId ? (
            <div className="mt-3 text-xs text-[#6B7280]">
              viewer情報が取得できない場合、Internal切替ボタンは無効になります。
            </div>
          ) : null}
        </div>

        {!errorMessage ? (
          <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
            <div className="min-h-0 flex-1 overflow-hidden">
              <AdminDataTable
                columns={workspaceColumns}
                rows={tableRows}
                renderCell={renderWorkspaceCell}
                getRowKey={(row) => String(row?.id || row?.raw?.id || "")}
                emptyText="No workspaces."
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
