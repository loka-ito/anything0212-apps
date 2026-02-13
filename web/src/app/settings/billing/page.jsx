"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
import { localDateTime } from "@/utils/dateFormatter";
import { formatInt } from "@/utils/formatters/numberFormatters";
import { HeaderBar } from "@/components/HeaderBar";

function DismissibleNotice({ tone = "success", children, onClose }) {
  const toneClass =
    tone === "error"
      ? "text-[#991B1B] bg-[#FEE2E2] border-[#FCA5A5]"
      : tone === "warning"
        ? "text-[#92400E] bg-[#FEF3C7] border-[#FCD34D]"
        : "text-[#065F46] bg-[#D1FAE5] border-[#6EE7B7]";

  return (
    <div
      className={`flex items-start justify-between gap-3 text-sm border px-3 py-2 rounded ${toneClass}`}
    >
      <div className="min-w-0">{children}</div>
      <button
        type="button"
        onClick={onClose}
        aria-label="閉じる"
        className="shrink-0 rounded px-1 leading-none opacity-80 hover:opacity-100"
      >
        ×
      </button>
    </div>
  );
}

function formatDateRange(startIso, endIso) {
  const start = startIso ? new Date(startIso) : null;
  const end = endIso ? new Date(endIso) : null;

  const validStart = start && !Number.isNaN(start.getTime());
  const validEnd = end && !Number.isNaN(end.getTime());

  if (!validStart || !validEnd) return "—";

  const fmt = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}/${m}/${day}`;
  };

  return `${fmt(start)} – ${fmt(end)}`;
}

function clampPercent(v) {
  if (!Number.isFinite(v)) return 0;
  if (v < 0) return 0;
  if (v > 100) return 100;
  return v;
}

function usageColor(percent) {
  const p = clampPercent(percent);
  if (p >= 90) return { bar: "bg-[#DC2626]", label: "text-[#DC2626]" }; // red
  if (p >= 70) return { bar: "bg-[#F59E0B]", label: "text-[#92400E]" }; // yellow
  return { bar: "bg-[#2563EB]", label: "text-[#1D4ED8]" }; // blue
}

function kindJa(kind) {
  if (kind === "run") return "Run";
  if (kind === "purchase") return "購入";
  if (kind === "adjustment") return "調整";
  if (kind === "expiration") return "失効";
  return "調整";
}

export default function BillingUsagePage() {
  // NOTE: Sidebar + main left padding are provided by AppShell (root layout).
  const queryClient = useQueryClient();
  const [isTopErrorDismissed, setIsTopErrorDismissed] = useState(false);
  const [isStartErrorDismissed, setIsStartErrorDismissed] = useState(false);
  const [isTopupErrorDismissed, setIsTopupErrorDismissed] = useState(false);

  const queryKey = useMemo(() => ["billing-usage"], []);

  const usageQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await apiFetch("/api/billing/usage");

      if (res.status === 401) return { authStatus: 401 };
      if (res.status === 403) return { authStatus: 403 };

      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        throw new Error(
          `When fetching /api/billing/usage, the response was [${res.status}] ${
            res.statusText
          }${bodyText ? ` ${bodyText}` : ""}`,
        );
      }

      const json = await res.json();
      return { authStatus: 200, payload: json };
    },
  });

  const authStatus = usageQuery.data?.authStatus;
  const data = usageQuery.data?.payload?.data;

  const isInternal = !!data?.isInternal;

  const planName = data?.planName || "";
  const periodStart = data?.billingPeriod?.start || null;
  const periodEnd = data?.billingPeriod?.end || null;

  const noActivePlan = !!data?.noActivePlan;
  const periodExpired = !!data?.periodExpired;

  const isTrialing = !!data?.isTrialing;

  const monthlyLimitRaw = data?.monthlyLimit;
  const monthlyLimit = Number(monthlyLimitRaw || 0);

  const cycleUsageRaw = data?.cycleUsage;
  const cycleUsage = Number(cycleUsageRaw || 0);

  const trialLimitRaw = data?.trial?.limit;
  const trialLimit = Number(trialLimitRaw || 300);

  const progressPct =
    monthlyLimit > 0 ? clampPercent((cycleUsage / monthlyLimit) * 100) : 0;
  const { bar: progressBarColor, label: progressLabelColor } =
    usageColor(progressPct);

  const balanceTotalRaw = data?.balanceTotal;
  const balanceTotal = Number(balanceTotalRaw || 0);
  const allocatableBalanceRaw = data?.allocatableBalance;
  const allocatableBalance = Number(allocatableBalanceRaw || 0);

  const monthlyRemainingRaw = data?.breakdown?.monthlyRemaining;
  const purchasedRemainingRaw = data?.breakdown?.purchasedRemaining;
  const purchasedNearestExpiry =
    data?.breakdown?.purchasedNearestExpiry || null;

  const monthlyRemaining = Number(monthlyRemainingRaw || 0);
  const purchasedRemaining = Number(purchasedRemainingRaw || 0);

  const recent = Array.isArray(data?.recent) ? data.recent : [];

  const canPurchaseCredits = !!data?.canPurchaseCredits;
  const purchaseDisabledReason = data?.purchaseDisabledReason
    ? String(data.purchaseDisabledReason)
    : null;

  const startSubscriptionMutation = useMutation({
    mutationFn: async () => {
      const res = await apiFetch("/api/billing/checkout", { method: "POST" });

      const json = await res.json().catch(() => null);

      if (!res.ok) {
        const message = json?.error?.message
          ? String(json.error.message)
          : `開始処理に失敗しました（${res.status}）`;
        throw new Error(message);
      }

      return json;
    },
    onSuccess: (json) => {
      const url = json?.url;
      if (url && typeof window !== "undefined") {
        window.location.href = String(url);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const topupMutation = useMutation({
    mutationFn: async () => {
      const res = await apiFetch("/api/billing/topup/checkout", {
        method: "POST",
      });

      if (res.status === 401) {
        throw new Error("ログインが必要です。");
      }
      if (res.status === 403) {
        throw new Error("オーナーのみ購入できます。");
      }

      const json = await res.json().catch(() => null);

      if (!res.ok) {
        const message = json?.error?.message
          ? String(json.error.message)
          : `Checkoutの作成に失敗しました（${res.status}）`;
        throw new Error(message);
      }

      return json;
    },
    onSuccess: (json) => {
      const url = json?.url;
      if (url && typeof window !== "undefined") {
        window.location.href = String(url);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const errorMessage = usageQuery.error
    ? usageQuery.error?.message || "読み込みに失敗しました"
    : null;
  const startSubscriptionErrorMessage = startSubscriptionMutation.error
    ? startSubscriptionMutation.error?.message || "開始処理に失敗しました"
    : null;
  const topupErrorMessage = topupMutation.error
    ? topupMutation.error?.message || "購入処理に失敗しました"
    : null;

  useEffect(() => {
    if (errorMessage) setIsTopErrorDismissed(false);
  }, [errorMessage]);

  useEffect(() => {
    if (startSubscriptionErrorMessage) setIsStartErrorDismissed(false);
  }, [startSubscriptionErrorMessage]);

  useEffect(() => {
    if (topupErrorMessage) setIsTopupErrorDismissed(false);
  }, [topupErrorMessage]);

  const purchasedExpiryText = purchasedNearestExpiry
    ? (() => {
        const d = new Date(purchasedNearestExpiry);
        if (Number.isNaN(d.getTime())) return "—";
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${y}/${m}/${day}`;
      })()
    : "—";

  const trialPct =
    trialLimit > 0 ? clampPercent((cycleUsage / trialLimit) * 100) : 0;

  if (usageQuery.isLoading) {
    return (
      <>
        <HeaderBar subtitle="設定" title="請求・利用状況" />
        <div className="min-h-screen bg-[#F5F5F7] font-inter">
          <div className="w-full bg-[#F5F5F7] px-4 sm:px-6 lg:px-10 py-10">
            <div className="mx-auto max-w-3xl">
              <div className="text-sm text-[#6B7280]">読み込み中...</div>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (authStatus === 401) {
    return (
      <>
        <HeaderBar subtitle="設定" title="請求・利用状況" />
        <div className="min-h-screen bg-[#F5F5F7] font-inter flex items-center justify-center p-6">
          <div className="max-w-[520px] w-full bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-lg font-semibold text-[#111827]">
              ログインが必要です
            </div>
            <div className="mt-2 text-sm text-[#6B7280]">
              利用状況を表示するにはログインしてください。
            </div>
            <div className="mt-4">
              <a
                href="/account/signin?callbackUrl=/settings/billing"
                className="inline-flex items-center px-3 py-2 text-sm rounded bg-[#007AFF] text-white hover:bg-[#006BE6]"
              >
                ログイン
              </a>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (authStatus === 403) {
    return (
      <>
        <HeaderBar subtitle="設定" title="請求・利用状況" />
        <div className="min-h-screen bg-[#F5F5F7] font-inter flex items-center justify-center p-6">
          <div className="max-w-[620px] w-full bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-lg font-semibold text-[#111827]">
              このページはオーナーのみ利用できます
            </div>
            <div className="mt-2 text-sm text-[#6B7280] leading-6">
              メンバー権限では、請求・利用状況の画面を表示できません。
              <br />
              オーナーに確認してください。
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <HeaderBar subtitle="設定" title="請求・利用状況" />
      <div className="w-full min-h-[calc(100vh-var(--header-height))] bg-[#F5F5F7] px-4 sm:px-6 lg:px-10 py-6">
        <div className="mx-auto max-w-3xl">
          {/* ① ヘッダー */}
          <div className="mb-5">
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#6B7280]">
              <div>
                <span className="text-[#374151]">プラン：</span>
                <span className="font-medium text-[#111827]">
                  {planName || "—"}
                </span>
              </div>
              <div>
                <span className="text-[#374151]">請求期間：</span>
                <span className="font-medium text-[#111827]">
                  {formatDateRange(periodStart, periodEnd)}
                </span>
              </div>
            </div>
          </div>

          {/* エラー */}
          {errorMessage && !isTopErrorDismissed ? (
            <div className="mb-5">
              <DismissibleNotice
                tone="error"
                onClose={() => setIsTopErrorDismissed(true)}
              >
                {errorMessage}
              </DismissibleNotice>
            </div>
          ) : null}

          {/* ✅ Internal UI */}
          {isInternal ? (
            <>
              <div className="bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="text-lg font-semibold text-[#111827]">
                  Internal（社内検証用）
                </div>
                <div className="mt-2 text-sm text-[#6B7280] leading-6">
                  課金や追加購入は発生しません。
                  <br />
                  クレジット上限の表示はありません（テスト用の残高のみ表示します）。
                </div>
              </div>

              <div className="mt-5 bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="text-sm text-[#6B7280]">参考：残高</div>
                <div className="mt-1 text-3xl font-semibold text-[#111827]">
                  {formatInt(balanceTotal)} クレジット
                </div>
              </div>

              <div className="mt-5 bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="text-sm font-semibold text-[#111827]">
                  最近の利用履歴
                </div>

                <div className="mt-4 overflow-auto border border-[#D2D2D7] rounded-[14px]">
                  <table className="min-w-[900px] w-full text-sm">
                    <thead className="bg-[#F3F4F6] text-[#374151]">
                      <tr>
                        <th className="text-left font-semibold p-2">日時</th>
                        <th className="text-left font-semibold p-2">種別</th>
                        <th className="text-left font-semibold p-2">内容</th>
                        <th className="text-right font-semibold p-2">
                          クレジット
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.length ? (
                        recent.map((r, idx) => {
                          const at = r?.at ? localDateTime(r.at) : "-";
                          const kind = kindJa(r?.kind);
                          const desc = r?.description || "";

                          const raw = Number(r?.creditsRaw || 0);
                          const abs = Math.abs(raw);
                          const valueText =
                            raw > 0
                              ? `+${formatInt(abs)}`
                              : `${formatInt(abs)}`;
                          const valueColor =
                            raw > 0 ? "text-[#065F46]" : "text-[#111827]";

                          const key = r?.id
                            ? String(r.id)
                            : `${at}-${kind}-${idx}`;

                          return (
                            <tr key={key} className="border-t border-[#D2D2D7]">
                              <td className="p-2 text-[#111827] whitespace-nowrap">
                                {at}
                              </td>
                              <td className="p-2 text-[#111827]">{kind}</td>
                              <td className="p-2 text-[#6B7280]">{desc}</td>
                              <td
                                className={`p-2 text-right font-mono text-xs ${valueColor}`}
                              >
                                {valueText}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td
                            className="p-3 text-sm text-[#6B7280]"
                            colSpan={4}
                          >
                            履歴がありません
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="mt-3 text-xs text-[#6B7280]">
                  ※ 表示は直近20件です
                </div>
              </div>
            </>
          ) : null}

          {/* no_active_plan */}
          {noActivePlan && !isInternal ? (
            <div className="bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <div className="text-lg font-semibold text-[#111827]">
                {periodExpired
                  ? "請求期間が終了しています"
                  : "現在、有効なプランがありません"}
              </div>
              <div className="mt-2 text-sm text-[#6B7280] leading-6">
                {periodExpired
                  ? "プラン状態の更新が完了するまで、このワークスペースでは実行できません。"
                  : "このワークスペースでは、実行やクレジットの利用ができません。"}
              </div>

              <div className="mt-4 flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => startSubscriptionMutation.mutate()}
                  disabled={startSubscriptionMutation.isPending}
                  className={`px-4 py-2 text-sm rounded text-white ${
                    !startSubscriptionMutation.isPending
                      ? "bg-[#007AFF] hover:bg-[#006BE6]"
                      : "bg-[#9CA3AF]"
                  }`}
                >
                  {startSubscriptionMutation.isPending
                    ? "準備中..."
                    : "Proを開始"}
                </button>
                <button
                  type="button"
                  disabled
                  className="px-4 py-2 text-sm rounded bg-[#D2D2D7] text-[#6B7280]"
                >
                  Teamを開始（準備中）
                </button>
              </div>

              {startSubscriptionErrorMessage && !isStartErrorDismissed ? (
                <div className="mt-4">
                  <DismissibleNotice
                    tone="error"
                    onClose={() => setIsStartErrorDismissed(true)}
                  >
                    {startSubscriptionErrorMessage}
                  </DismissibleNotice>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Trial UI */}
          {!noActivePlan && isTrialing && !isInternal ? (
            <div className="bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <div className="flex items-center gap-2">
                <div className="px-3 py-1 text-xs font-semibold rounded bg-[#2563EB] text-white">
                  無料トライアル中
                </div>
                <div className="text-sm text-[#6B7280]">
                  300クレジットまで利用できます
                </div>
              </div>

              <div className="mt-4">
                <div className="flex items-end justify-between gap-4 flex-col sm:flex-row">
                  <div>
                    <div className="text-sm text-[#6B7280]">使用済み</div>
                    <div
                      className={`mt-1 text-xl font-semibold text-[#111827]`}
                    >
                      {formatInt(cycleUsage)} / {formatInt(trialLimit)}{" "}
                      クレジット
                    </div>
                  </div>
                  <div className="text-sm text-[#6B7280]">
                    {formatInt(trialPct)}%
                  </div>
                </div>

                <div className="mt-3 text-sm text-[#6B7280]">
                  実行可能残高:{" "}
                  <span className="font-semibold text-[#111827]">
                    {formatInt(allocatableBalance)} クレジット
                  </span>
                </div>

                <div className="mt-4 w-full h-[12px] bg-[#D2D2D7] rounded overflow-hidden">
                  <div
                    className="h-full bg-[#2563EB]"
                    style={{ width: `${trialPct}%` }}
                  />
                </div>

                <div className="mt-3 text-xs text-[#6B7280] leading-5">
                  トライアルのクレジットは、有料プラン開始時に引き継がれません。
                </div>
              </div>

              <div className="mt-4 flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => startSubscriptionMutation.mutate()}
                  disabled={startSubscriptionMutation.isPending}
                  className={`px-4 py-2 text-sm rounded text-white ${
                    !startSubscriptionMutation.isPending
                      ? "bg-[#007AFF] hover:bg-[#006BE6]"
                      : "bg-[#9CA3AF]"
                  }`}
                >
                  {startSubscriptionMutation.isPending
                    ? "準備中..."
                    : "Proを開始"}
                </button>
                <button
                  type="button"
                  disabled
                  className="px-4 py-2 text-sm rounded bg-[#D2D2D7] text-[#6B7280]"
                >
                  Teamにアップグレード（準備中）
                </button>
              </div>
            </div>
          ) : null}

          {/* Paid UI */}
          {!noActivePlan && !isTrialing && !isInternal ? (
            <>
              {/* ② 進捗バー（分母が取れない場合は出さない） */}
              {monthlyLimit > 0 ? (
                <div className="bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                  <div className="flex items-end justify-between gap-4 flex-col sm:flex-row">
                    <div>
                      <div className="text-sm text-[#6B7280]">今期の使用量</div>
                      <div
                        className={`mt-1 text-xl font-semibold ${progressLabelColor}`}
                      >
                        {formatInt(cycleUsage)} / {formatInt(monthlyLimit)}{" "}
                        クレジット使用中
                      </div>
                    </div>
                    <div className="text-sm text-[#6B7280]">
                      {formatInt(progressPct)}%
                    </div>
                  </div>

                  <div className="mt-4 w-full h-[12px] bg-[#D2D2D7] rounded overflow-hidden">
                    <div
                      className={`h-full ${progressBarColor}`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>

                  <div className="mt-3 text-xs text-[#6B7280] leading-5">
                    Run の消費のみをカウントしています。
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                  <div className="text-sm font-semibold text-[#111827]">
                    プラン未確定 / 設定中
                  </div>
                  <div className="mt-2 text-sm text-[#6B7280] leading-6">
                    いまは上限の計算ができないため、使用率の表示を省略しています。
                  </div>
                </div>
              )}

              {/* ③ 残りクレジット（総残高） */}
              <div className="mt-5 bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="text-sm text-[#6B7280]">実行可能残高</div>
                <div className="mt-1 text-3xl font-semibold text-[#111827]">
                  {formatInt(allocatableBalance)} クレジット
                </div>
                <div className="mt-2 text-xs text-[#6B7280]">
                  参考: 総残高 {formatInt(balanceTotal)} クレジット
                </div>
              </div>

              {/* ④ 内訳 */}
              <div className="mt-5 bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="text-sm font-semibold text-[#111827]">内訳</div>
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="border border-[#D2D2D7] rounded p-4 bg-[#F5F5F7]">
                    <div className="text-sm text-[#6B7280]">
                      月次クレジット（今期のみ）
                    </div>
                    <div className="mt-1 text-xl font-semibold text-[#111827]">
                      {formatInt(monthlyRemaining)} クレジット
                    </div>
                  </div>

                  <div className="border border-[#D2D2D7] rounded p-4 bg-[#F5F5F7]">
                    <div className="text-sm text-[#6B7280]">
                      追加購入クレジット
                    </div>
                    <div className="mt-1 text-xl font-semibold text-[#111827]">
                      {formatInt(purchasedRemaining)} クレジット
                    </div>
                    <div className="mt-2 text-xs text-[#6B7280]">
                      最短期限：{purchasedExpiryText}
                    </div>
                  </div>
                </div>
              </div>

              {/* ⑤ 最近の利用履歴 */}
              <div className="mt-5 bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="text-sm font-semibold text-[#111827]">
                  最近の利用履歴
                </div>

                <div className="mt-4 overflow-auto border border-[#D2D2D7] rounded-[14px]">
                  <table className="min-w-[900px] w-full text-sm">
                    <thead className="bg-[#F3F4F6] text-[#374151]">
                      <tr>
                        <th className="text-left font-semibold p-2">日時</th>
                        <th className="text-left font-semibold p-2">種別</th>
                        <th className="text-left font-semibold p-2">内容</th>
                        <th className="text-right font-semibold p-2">
                          クレジット
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.length ? (
                        recent.map((r, idx) => {
                          const at = r?.at ? localDateTime(r.at) : "-";
                          const kind = kindJa(r?.kind);
                          const desc = r?.description || "";

                          const raw = Number(r?.creditsRaw || 0);
                          const abs = Math.abs(raw);
                          const valueText =
                            raw > 0
                              ? `+${formatInt(abs)}`
                              : `${formatInt(abs)}`;
                          const valueColor =
                            raw > 0 ? "text-[#065F46]" : "text-[#111827]";

                          const key = r?.id
                            ? String(r.id)
                            : `${at}-${kind}-${idx}`;

                          return (
                            <tr key={key} className="border-t border-[#D2D2D7]">
                              <td className="p-2 text-[#111827] whitespace-nowrap">
                                {at}
                              </td>
                              <td className="p-2 text-[#111827]">{kind}</td>
                              <td className="p-2 text-[#6B7280]">{desc}</td>
                              <td
                                className={`p-2 text-right font-mono text-xs ${valueColor}`}
                              >
                                {valueText}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td
                            className="p-3 text-sm text-[#6B7280]"
                            colSpan={4}
                          >
                            履歴がありません
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="mt-3 text-xs text-[#6B7280]">
                  ※ 表示は直近20件です
                </div>
              </div>

              {/* ⑥ CTA */}
              <div className="mt-5 bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="flex items-start justify-between gap-4 flex-col sm:flex-row">
                  <div>
                    <div className="text-sm font-semibold text-[#111827]">
                      クレジットが足りなくなりそうなとき
                    </div>
                    <div className="mt-1 text-sm text-[#6B7280] leading-6">
                      追加購入クレジットは繰り越されるので、必要なときに買い足せます。
                    </div>
                    {isTrialing ? (
                      <div className="mt-2 text-xs text-[#6B7280]">
                        ※ トライアル期間中は追加購入できません
                      </div>
                    ) : null}

                    {!isTrialing && purchaseDisabledReason ? (
                      <div className="mt-2 text-xs text-[#6B7280]">
                        ※ {purchaseDisabledReason}
                      </div>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => topupMutation.mutate()}
                    disabled={!canPurchaseCredits || topupMutation.isPending}
                    className={`px-4 py-2 text-sm rounded text-white ${
                      canPurchaseCredits && !topupMutation.isPending
                        ? "bg-[#007AFF] hover:bg-[#006BE6]"
                        : "bg-[#9CA3AF]"
                    }`}
                  >
                    {topupMutation.isPending
                      ? "準備中..."
                      : "クレジットを追加購入"}
                  </button>
                </div>

                {topupErrorMessage && !isTopupErrorDismissed ? (
                  <div className="mt-4">
                    <DismissibleNotice
                      tone="error"
                      onClose={() => setIsTopupErrorDismissed(true)}
                    >
                      {topupErrorMessage}
                    </DismissibleNotice>
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}
