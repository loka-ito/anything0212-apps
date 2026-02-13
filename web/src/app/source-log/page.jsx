"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";
import { HistoryList } from "@/components/InfluencerDiscovery/HistoryList";
import { HistoryDetail } from "@/components/InfluencerDiscovery/HistoryDetail";
import { HeaderBar } from "@/components/HeaderBar";
import { HistoryHeaderControls } from "@/components/SourceLogPage/HistoryHeaderControls";
import { PlatformIcon } from "@/components/ContentsPage/PlatformIcon";
import { useRouter, useSearchParams } from "@/utils/navigation";
import localizeErrorMessageJa from "@/utils/localizeErrorMessageJa";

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

function getPlatformLabel(platformRaw) {
  const platform = String(platformRaw || "").toLowerCase();
  if (platform === "instagram") return "Instagram";
  if (platform === "tiktok") return "TikTok";
  if (platform === "youtube") return "YouTube";
  if (platform === "x") return "X";
  return "不明";
}

function summarizeSearchQueryForHeader(raw) {
  const text = String(raw || "").trim();
  if (!text) return "";

  const parts = text
    .split(",")
    .map((s) => String(s || "").trim())
    .filter(Boolean);

  if (parts.length <= 2) return text;
  return `${parts[0]}, ${parts[1]} 他${parts.length - 2}名`;
}

export default function SourceLogPage() {
  // NOTE: Sidebar + main left padding are provided by AppShell (root layout).
  const router = useRouter();
  const searchParams = useSearchParams();
  const [queryFilter, setQueryFilter] = useState("");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [runFilter, setRunFilter] = useState("all");
  const workspaceId = getStoredWorkspaceId();

  const selectedRunId = useMemo(() => {
    const raw = String(searchParams.get("runId") || "").trim();
    return raw || null;
  }, [searchParams]);

  const setSelectedRunId = useCallback(
    (runId) => {
      const nextId = String(runId || "").trim();
      const nextParams = new URLSearchParams(searchParams);

      if (nextId) nextParams.set("runId", nextId);
      else nextParams.delete("runId");

      const query = nextParams.toString();
      router.push(query ? `/source-log?${query}` : "/source-log");
    },
    [router, searchParams],
  );

  // 履歴一覧
  const {
    data: historyData,
    isLoading: historyLoading,
    error: historyErr,
    refetch: historyRefetch,
  } = useQuery({
    queryKey: ["history", workspaceId || "none", { limit: 100 }],
    queryFn: async () => {
      const res = await apiFetch(`/api/history?limit=100`);
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          json?.error?.message ||
          json?.message ||
          `履歴の取得に失敗しました: [${res.status}] ${res.statusText}`;
        throw new Error(
          localizeErrorMessageJa(msg, { fallbackGeneric: true }) ||
            "履歴の取得に失敗しました",
        );
      }

      // ✅ API 側で BLOCKED を完全除外するため、フロント側のフィルタは不要
      // （念のため残していた二重ガードを削除）

      return json || {};
    },
  });

  // 履歴詳細
  const {
    data: selectedRunData,
    isLoading: runLoading,
    error: runError,
  } = useQuery({
    queryKey: ["history", workspaceId || "none", selectedRunId],
    queryFn: async () => {
      const res = await apiFetch(`/api/history/${selectedRunId}`);
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          json?.error?.message ||
          json?.message ||
          `履歴詳細の取得に失敗しました: [${res.status}] ${res.statusText}`;
        throw new Error(
          localizeErrorMessageJa(msg, { fallbackGeneric: true }) ||
            "履歴詳細の取得に失敗しました",
        );
      }
      return json || {};
    },
    enabled: !!selectedRunId,
  });

  const isDetailMode = !!selectedRunId;
  const allRuns = historyData?.runs || [];

  const filteredRuns = useMemo(() => {
    const query = String(queryFilter || "")
      .trim()
      .toLowerCase();
    const platform = String(platformFilter || "all").toLowerCase();
    const runId = String(runFilter || "all");
    const fromTs = periodFrom
      ? new Date(`${periodFrom}T00:00:00`).getTime()
      : null;
    const toTs = periodTo
      ? new Date(`${periodTo}T23:59:59.999`).getTime()
      : null;

    return (allRuns || []).filter((r) => {
      if (query) {
        const hay = String(r?.search_query || "").toLowerCase();
        if (!hay.includes(query)) return false;
      }

      if (platform !== "all") {
        const p = String(r?.platform || "").toLowerCase();
        if (p !== platform) return false;
      }

      if (runId !== "all") {
        if (String(r?.id || "") !== runId) return false;
      }

      if (fromTs || toTs) {
        const ts = r?.created_at ? new Date(r.created_at).getTime() : null;
        if (fromTs && (!ts || ts < fromTs)) return false;
        if (toTs && (!ts || ts > toTs)) return false;
      }

      return true;
    });
  }, [allRuns, queryFilter, platformFilter, runFilter, periodFrom, periodTo]);

  const detailTitle = useMemo(() => {
    if (!isDetailMode) return "";
    const fromDetail = summarizeSearchQueryForHeader(
      selectedRunData?.run?.search_query,
    );
    if (fromDetail) return fromDetail;
    const fromList = summarizeSearchQueryForHeader(
      (allRuns || []).find((r) => String(r?.id) === String(selectedRunId))
        ?.search_query,
    );
    if (fromList) return fromList;
    return `Run:${selectedRunId}`;
  }, [isDetailMode, selectedRunData, allRuns, selectedRunId]);

  const detailMeta = useMemo(() => {
    if (!isDetailMode) return null;
    const run = selectedRunData?.run || null;
    const status = run?.status || null;
    let createdAtLabel = null;
    if (run?.created_at) {
      try {
        createdAtLabel = new Date(run.created_at).toLocaleString("ja-JP");
      } catch {
        createdAtLabel = null;
      }
    }
    return {
      badge: statusBadge(status),
      status,
      createdAtLabel,
    };
  }, [isDetailMode, selectedRunData]);

  const detailRunSummary = useMemo(() => {
    if (!isDetailMode) return null;
    const run = selectedRunData?.run || null;
    const listRun =
      (allRuns || []).find((r) => String(r?.id) === String(selectedRunId)) ||
      null;

    const platform = String(
      run?.platform || listRun?.platform || "",
    ).toLowerCase();
    const searchType = String(
      run?.search_type || listRun?.search_type || "",
    ).toLowerCase();
    const isManualRegister = searchType === "manual_register";

    const postCountFromList = Number(listRun?.results_count);
    const creatorCountFromList = Number(listRun?.creators_count);
    const postCountFromDetail = Array.isArray(run?.results)
      ? run.results.length
      : 0;
    const creatorCountFromDetail = Array.isArray(run?.creators)
      ? run.creators.length
      : 0;

    const postCount = Number.isFinite(postCountFromList)
      ? postCountFromList
      : postCountFromDetail;
    const creatorCount = Number.isFinite(creatorCountFromList)
      ? creatorCountFromList
      : creatorCountFromDetail;

    return {
      platform,
      platformLabel: getPlatformLabel(platform),
      postCount,
      creatorCount,
      isManualRegister,
      leadingIconClass: isManualRegister ? "far fa-user" : "far fa-image",
    };
  }, [allRuns, isDetailMode, selectedRunData, selectedRunId]);

  return (
    <>
      {isDetailMode ? (
        <HeaderBar className="bg-[#F5F5F7] z-[70]" paddingClassName="px-10">
          <div className="min-h-[56px] flex items-center justify-between gap-4 text-sm">
            <div className="min-w-0 flex items-center gap-2">
              <a href="/source-log" className="text-[#86868B] hover:underline">
                データ取得履歴
              </a>
              <span className="text-[#86868B]">›</span>
              <span className="min-w-0 inline-flex items-center gap-1.5">
                {detailRunSummary ? (
                  <i
                    className={`${detailRunSummary.leadingIconClass} text-sm text-[#6B7280]`}
                    aria-hidden="true"
                  />
                ) : null}
                <span className="text-[#1D1D1F] font-semibold truncate">
                  {detailTitle}
                </span>
              </span>
              {detailRunSummary ? (
                <>
                  <span className="text-[#D2D2D7]">｜</span>
                  <span className="min-w-0 inline-flex items-center gap-1.5 text-xs text-[#6B7280]">
                    <PlatformIcon
                      platform={detailRunSummary.platform}
                      className="h-3.5 w-3.5 text-[#6B7280]"
                    />
                    <span>{detailRunSummary.platformLabel}</span>
                    <span className="text-[#D2D2D7]">/</span>
                    <span className="truncate">
                      {detailRunSummary.isManualRegister
                        ? `クリエイター ${detailRunSummary.creatorCount}件`
                        : `投稿 ${detailRunSummary.postCount}件 / クリエイター ${detailRunSummary.creatorCount}件`}
                    </span>
                  </span>
                </>
              ) : null}
            </div>
            {detailMeta ? (
              <div className="shrink-0 flex items-center gap-2 text-xs text-[#6B7280]">
                {detailMeta?.status ? (
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${detailMeta.badge.cls}`}
                    title={detailMeta.status}
                  >
                    {detailMeta.badge.label}
                  </span>
                ) : null}
                {detailMeta?.createdAtLabel ? (
                  <span className="text-xs text-[#6B7280] tabular-nums">
                    {detailMeta.createdAtLabel}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </HeaderBar>
      ) : (
        <HeaderBar className="bg-[#F5F5F7] z-[70]" paddingClassName="px-0">
          <HistoryHeaderControls
            title="データ取得履歴"
            count={filteredRuns.length}
            queryFilter={queryFilter}
            setQueryFilter={setQueryFilter}
            platformFilter={platformFilter}
            setPlatformFilter={setPlatformFilter}
            periodFrom={periodFrom}
            periodTo={periodTo}
            setPeriodFrom={setPeriodFrom}
            setPeriodTo={setPeriodTo}
            runFilter={runFilter}
            setRunFilter={setRunFilter}
          />
        </HeaderBar>
      )}

      <div className="w-full max-w-none h-[calc(100vh-var(--header-height))] min-h-0 flex flex-col overflow-auto bg-[#F5F5F7] relative">
        <div className="flex-1 min-h-0 bg-[#F5F5F7] pt-3 pb-4 px-10">
          {/* 1カラム切り替え式: 一覧 → 詳細 → 戻る */}
          {!isDetailMode ? (
            <div className="h-full min-h-0">
              <HistoryList
                historyData={historyData}
                historyLoading={historyLoading}
                historyErr={historyErr}
                selectedRunId={selectedRunId}
                setSelectedRunId={setSelectedRunId}
                historyRefetch={historyRefetch}
                runs={filteredRuns}
                hideToolbar
                hideLegacyFilters
              />
            </div>
          ) : (
            <div className="h-full min-h-0 overflow-hidden flex flex-col">
              <HistoryDetail
                selectedRunId={selectedRunId}
                selectedRunData={selectedRunData}
                runLoading={runLoading}
                runError={runError}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
