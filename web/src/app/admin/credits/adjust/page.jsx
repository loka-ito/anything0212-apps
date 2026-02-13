"use client";

import { useCallback, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
import AdminAppleShell from "@/app/admin/_components/AdminAppleShell";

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

export default function AdminCreditsAdjustPage() {
  const queryClient = useQueryClient();

  const [workspaceId, setWorkspaceId] = useState("");
  const [deltaCredits, setDeltaCredits] = useState("");
  const [reason, setReason] = useState("");
  const [runId, setRunId] = useState("");

  const [uiError, setUiError] = useState(null);
  const [uiSuccess, setUiSuccess] = useState(null);

  const parsed = useMemo(() => {
    const wid = String(workspaceId || "").trim();
    const dc = String(deltaCredits || "").trim();
    const rid = String(runId || "").trim();

    return {
      workspaceId: wid ? Number(wid) : null,
      deltaCredits: dc ? Number(dc) : null,
      reason: String(reason || "").trim(),
      runId: rid ? Number(rid) : null,
    };
  }, [workspaceId, deltaCredits, reason, runId]);

  const adjustMutation = useMutation({
    mutationFn: async () => {
      setUiError(null);
      setUiSuccess(null);

      const wid = parsed.workspaceId;
      const dc = parsed.deltaCredits;
      const rsn = parsed.reason;
      const rid = parsed.runId;

      if (!Number.isFinite(wid) || wid <= 0) {
        throw new Error("workspaceId が不正です");
      }
      if (!Number.isFinite(dc) || dc === 0) {
        throw new Error("deltaCredits は 0 以外の数値を指定してください");
      }
      if (!rsn) {
        throw new Error("reason（調整理由）は必須です");
      }

      const body = {
        workspaceId: wid,
        deltaCredits: dc,
        reason: rsn,
      };
      if (Number.isFinite(rid) && rid > 0) {
        body.runId = rid;
      }

      const res = await apiFetch("/api/admin/credits/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.status === 401) {
        return { authStatus: 401 };
      }
      if (res.status === 403) {
        return { authStatus: 403 };
      }
      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        throw new Error(
          `Failed to POST /api/admin/credits/adjust: [${res.status}] ${
            res.statusText
          }${bodyText ? ` ${bodyText}` : ""}`,
        );
      }

      const payload = await res.json();
      return { authStatus: 200, payload };
    },
    onSuccess: (result) => {
      if (result?.authStatus === 401) {
        setUiError("ログインが必要です");
        return;
      }
      if (result?.authStatus === 403) {
        setUiError("権限がありません（admin専用）");
        return;
      }

      const data = result?.payload?.data;
      const eventId = data?.eventId;
      const newBalance = data?.newBalance;

      setUiSuccess({ eventId, newBalance });
      queryClient.invalidateQueries({ queryKey: ["admin-workspaces"] });
    },
    onError: (e) => {
      setUiError(e?.message || "調整に失敗しました");
    },
  });

  const canSubmit =
    parsed.reason &&
    Number.isFinite(parsed.workspaceId) &&
    parsed.workspaceId > 0 &&
    Number.isFinite(parsed.deltaCredits) &&
    parsed.deltaCredits !== 0;

  const submitDisabled = !canSubmit || adjustMutation.isPending;

  const handleSubmit = useCallback(
    (e) => {
      e.preventDefault();
      adjustMutation.mutate();
    },
    [adjustMutation],
  );

  return (
    <AdminAppleShell
      title="Credits adjust"
      subtitle="credit_adjustment を追加して残高を増減します（監査イベントとしてDBに残ります）"
      activePath="/admin/credits/adjust"
    >
      <div className="rounded-3xl border border-[#E5E7EB] bg-white p-4 shadow-[0_12px_30px_rgba(17,24,39,0.06)] sm:p-5">
        <div className="text-sm text-[#374151]">
          <div className="mb-2 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="font-semibold text-[#111827]">符号ルール</div>
            <ul className="list-disc pl-5 mt-1">
              <li>
                消費（課金で減る分）: <span className="font-mono">-</span>
              </li>
              <li>
                付与/返金（増える分）: <span className="font-mono">+</span>
              </li>
            </ul>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 grid gap-3">
          <label className="grid gap-1">
            <div className="text-xs text-[#6B7280]">workspaceId（必須）</div>
            <input
              value={workspaceId}
              onChange={(e) => setWorkspaceId(e.target.value)}
              inputMode="numeric"
              className="rounded-xl border border-[#D1D5DB] bg-white px-3 py-2 text-sm outline-none transition focus:border-[#93C5FD] focus:ring-2 focus:ring-[#DBEAFE]"
              placeholder="例: 123"
            />
          </label>

          <label className="grid gap-1">
            <div className="text-xs text-[#6B7280]">
              deltaCredits（必須 / 0禁止）
            </div>
            <input
              value={deltaCredits}
              onChange={(e) => setDeltaCredits(e.target.value)}
              inputMode="decimal"
              className="rounded-xl border border-[#D1D5DB] bg-white px-3 py-2 text-sm font-mono outline-none transition focus:border-[#93C5FD] focus:ring-2 focus:ring-[#DBEAFE]"
              placeholder="例: +200（返金/付与）, -200（追加消費）"
            />
          </label>

          <label className="grid gap-1">
            <div className="text-xs text-[#6B7280]">reason（必須）</div>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="rounded-xl border border-[#D1D5DB] bg-white px-3 py-2 text-sm outline-none transition focus:border-[#93C5FD] focus:ring-2 focus:ring-[#DBEAFE]"
              placeholder="例: repair差額調整"
            />
          </label>

          <label className="grid gap-1">
            <div className="text-xs text-[#6B7280]">runId（任意）</div>
            <input
              value={runId}
              onChange={(e) => setRunId(e.target.value)}
              inputMode="numeric"
              className="rounded-xl border border-[#D1D5DB] bg-white px-3 py-2 text-sm outline-none transition focus:border-[#93C5FD] focus:ring-2 focus:ring-[#DBEAFE]"
              placeholder="例: 456"
            />
          </label>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={submitDisabled}
              className={`rounded-xl px-4 py-2 text-sm font-medium text-white ${
                submitDisabled
                  ? "bg-[#9CA3AF]"
                  : "bg-[#2563EB] transition-colors hover:bg-[#1D4ED8]"
              }`}
            >
              {adjustMutation.isPending ? "Submitting..." : "Submit"}
            </button>
            <a
              href="/admin/workspaces"
              className="rounded-xl border border-[#D1D5DB] bg-white px-4 py-2 text-sm text-[#111827] transition-colors hover:bg-[#F8FAFC]"
            >
              Back
            </a>
          </div>
        </form>

        {uiError ? (
          <div className="mt-4 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-sm text-[#991B1B]">
            {uiError}
          </div>
        ) : null}

        {uiSuccess ? (
          <div className="mt-4 rounded-xl border border-[#6EE7B7] bg-[#ECFDF3] px-3 py-2 text-sm text-[#065F46]">
            <div>OK: eventId={String(uiSuccess.eventId || "—")}</div>
            {uiSuccess.newBalance != null ? (
              <div>newBalance={formatCredits(uiSuccess.newBalance)}</div>
            ) : null}
          </div>
        ) : null}
      </div>
    </AdminAppleShell>
  );
}
