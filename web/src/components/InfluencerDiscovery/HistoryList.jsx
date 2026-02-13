import React from "react";
import { PlatformIcon } from "@/components/ContentsPage/PlatformIcon";

const PHASE_IMPACT = {
  host_images: "画像URLのホスティングが未反映になる可能性",
  upsert_search_run: "runの保存状態が正しく更新されない可能性",
  ensure_tables_failed: "正規化テーブルの作成/更新ができず保存が欠ける可能性",
  creators_upsert_failed:
    "Creator詳細（プロフィール/フォロワー/related_profiles/Latest12）が欠ける可能性",
  creators_supplement_failed: "Creator紐付け（creator_id補完）が欠ける可能性",
  posts_upsert_failed: "投稿（run_posts / content_sources）が欠ける可能性",
  run_creators_insert_failed:
    "run単位のCreator集計（run_creators）が欠ける可能性",
  latest12_upsert_failed:
    "Latest12（latest12_posts / has_latest12）が欠ける可能性",
  creator_related_agg_failed:
    "関連集計（avg_*_related / latest_related_posted_at）が欠ける可能性",
  fallback_posts_failed: "fallbackでの投稿保存が未実行の可能性",
  verify_posts: "0件扱いでfailedになる可能性",
  finalize: "最終ステータス更新が欠ける可能性",
  build_creators_failed:
    "プロフィール取得はできても creators 正規保存が欠ける可能性",
};

function extractPhases(errorMessage) {
  if (!errorMessage) return [];
  const text = String(errorMessage);
  const matches = Array.from(text.matchAll(/\[phase=([^\]]+)\]/g));
  const phases = matches.map((m) => m[1]).filter(Boolean);
  return Array.from(new Set(phases));
}

function impactLine(errorMessage) {
  const phases = extractPhases(errorMessage);
  const impacts = phases.map((p) => PHASE_IMPACT[p]).filter(Boolean);
  if (impacts.length === 0) return null;
  return impacts.slice(0, 2).join(" / ");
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

export function HistoryList({
  historyData,
  historyLoading,
  historyErr,
  selectedRunId,
  setSelectedRunId,
  historyRefetch,
  runs = null,
  hideToolbar = false,
  hideLegacyFilters = false,
}) {
  const allRuns = historyData?.runs || [];

  // フィルター
  const [showFilters, setShowFilters] = React.useState(false);
  const [filters, setFilters] = React.useState({
    query: "",
    type: "all", // account|hashtag|location|mention
    postsMin: "",
    postsMax: "",
    creatorsMin: "",
    creatorsMax: "",
    from: "",
    to: "",
  });
  const clearFilters = () =>
    setFilters({
      query: "",
      type: "all",
      postsMin: "",
      postsMax: "",
      creatorsMin: "",
      creatorsMax: "",
      from: "",
      to: "",
    });

  const filtered = React.useMemo(() => {
    const inc = (a, b) =>
      (a || "").toLowerCase().includes((b || "").toLowerCase());
    const fromTs = filters.from ? new Date(filters.from).getTime() : null;
    const toTs = filters.to ? new Date(filters.to).getTime() : null;

    return (allRuns || []).filter((r) => {
      if (filters.query && !inc(r.search_query, filters.query)) return false;
      if (filters.type !== "all" && r.search_type !== filters.type)
        return false;
      const posts = Number(r.results_count || 0);
      if (filters.postsMin !== "" && posts < Number(filters.postsMin))
        return false;
      if (filters.postsMax !== "" && posts > Number(filters.postsMax))
        return false;
      const creators = Number(r.creators_count ?? 0);
      if (filters.creatorsMin !== "" && creators < Number(filters.creatorsMin))
        return false;
      if (filters.creatorsMax !== "" && creators > Number(filters.creatorsMax))
        return false;
      if (fromTs || toTs) {
        const ts = r.created_at ? new Date(r.created_at).getTime() : null;
        if (fromTs && (!ts || ts < fromTs)) return false;
        if (toTs && (!ts || ts > toTs)) return false;
      }
      return true;
    });
  }, [allRuns, filters]);

  const effectiveRuns = Array.isArray(runs) ? runs : filtered;
  const shownCount = Array.isArray(runs) ? runs.length : filtered.length;

  const getPlatformLabel = (platformRaw) => {
    const platform = String(platformRaw || "").toLowerCase();
    if (platform === "instagram") return "Instagram";
    if (platform === "tiktok") return "TikTok";
    if (platform === "youtube") return "YouTube";
    if (platform === "x") return "X";
    return "不明";
  };

  const rootClassName = hideToolbar
    ? "md:col-span-1 h-full min-h-0 flex flex-col"
    : "bg-white rounded-xl border border-[#E5E7EB] shadow-sm md:col-span-1";
  const listClassName = hideToolbar ? "py-4 space-y-2.5" : "p-3 space-y-2.5";

  return (
    <div className={rootClassName}>
      {!hideToolbar ? (
        <div className="p-4 border-b border-[#E5E7EB] flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#111827]">
            検索履歴 ({shownCount}/{allRuns.length})
          </h2>
          <div className="flex items-center gap-2">
            {!hideLegacyFilters ? (
              <button
                onClick={() => setShowFilters((v) => !v)}
                className="text-sm text-[#374151] border border-[#E5E7EB] px-3 py-1.5 rounded-md bg-white hover:bg-[#F9FAFB]"
              >
                🔍 フィルター{showFilters ? "を隠す" : "を表示"}
              </button>
            ) : null}
            <button
              onClick={() => historyRefetch()}
              className="text-sm text-[#2563EB] hover:underline"
            >
              更新
            </button>
          </div>
        </div>
      ) : null}

      {!hideLegacyFilters && showFilters ? (
        <div className="p-3 border-b border-[#E5E7EB] grid grid-cols-1 md:grid-cols-4 gap-2">
          <div>
            <label className="block text-xs text-[#6B7280]">クエリ</label>
            <input
              className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
              value={filters.query}
              onChange={(e) =>
                setFilters((f) => ({ ...f, query: e.target.value }))
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[#6B7280]">タイプ</label>
            <select
              className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
              value={filters.type}
              onChange={(e) =>
                setFilters((f) => ({ ...f, type: e.target.value }))
              }
            >
              <option value="all">すべて</option>
              <option value="account">account</option>
              <option value="hashtag">hashtag</option>
              <option value="location">location</option>
              <option value="mention">mention</option>
            </select>
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">投稿 最小</label>
              <input
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                inputMode="numeric"
                value={filters.postsMin}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, postsMin: e.target.value }))
                }
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">投稿 最大</label>
              <input
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                inputMode="numeric"
                value={filters.postsMax}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, postsMax: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                クリエイター 最小
              </label>
              <input
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                inputMode="numeric"
                value={filters.creatorsMin}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, creatorsMin: e.target.value }))
                }
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                クリエイター 最大
              </label>
              <input
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                inputMode="numeric"
                value={filters.creatorsMax}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, creatorsMax: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">日付(自)</label>
              <input
                type="date"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.from}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, from: e.target.value }))
                }
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">日付(至)</label>
              <input
                type="date"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.to}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, to: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="self-end">
            <button
              onClick={clearFilters}
              className="w-full px-3 py-2 text-sm rounded-md border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]"
            >
              すべてクリア
            </button>
          </div>
        </div>
      ) : null}

      <div
        className={
          hideToolbar
            ? "h-full min-h-0 overflow-y-auto"
            : "max-h-[60vh] overflow-y-auto"
        }
      >
        {historyLoading ? (
          <div className="p-4 text-sm text-[#6B7280]">読み込み中...</div>
        ) : historyErr ? (
          <div className="p-4 text-sm text-red-700">
            {historyErr.message || "履歴取得に失敗しました"}
          </div>
        ) : (effectiveRuns || []).length === 0 ? (
          <div className="p-6 text-sm text-[#6B7280]">
            条件に一致する履歴がありません
          </div>
        ) : (
          <ul className={listClassName}>
            {effectiveRuns.map((r) => {
              const badge = statusBadge(r.status);
              const isSelected =
                String(selectedRunId || "") === String(r.id || "");
              const showErr =
                String(r.status || "").toLowerCase() === "failed" ||
                String(r.status || "").toLowerCase() === "saved_with_warnings";

              const impact = impactLine(r.error_message);
              const isManualRegister =
                String(r.search_type || "").toLowerCase() === "manual_register";
              const leadingIconClass = isManualRegister
                ? "far fa-user"
                : "far fa-image";
              const platformLabel = getPlatformLabel(r.platform);
              const creatorsCountText =
                typeof r.creators_count === "number"
                  ? `クリエイター ${r.creators_count}件`
                  : "クリエイター -";
              const postAndCreatorText = isManualRegister
                ? creatorsCountText
                : `投稿 ${r.results_count}件${
                    typeof r.creators_count === "number"
                      ? ` / ${creatorsCountText}`
                      : ""
                  }`;
              const supportIdLabel = `Run:${r.id}`;

              return (
                <li key={r.id}>
                  <button
                    onClick={() => setSelectedRunId(r.id)}
                    className={`w-full text-left px-4 py-3.5 rounded-2xl border transition-all ${
                      isSelected
                        ? "bg-[#F0F7FF] border-[#93C5FD] ring-1 ring-[#DBEAFE] shadow-[0_4px_14px_rgba(37,99,235,0.12)]"
                        : "bg-white border-[#D2D2D7] shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:bg-[#FCFCFD] hover:shadow-[0_8px_24px_rgba(15,23,42,0.08)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex items-center gap-2">
                        <i
                          className={`${leadingIconClass} text-sm text-[#6B7280] w-4 text-center`}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-medium text-[#1D1D1F] truncate">
                          {r.search_query}
                        </span>
                      </div>

                      <div className="shrink-0 w-[260px] flex items-center">
                        <div className="w-[92px] flex justify-start">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${badge.cls}`}
                            title={r.status || ""}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <span className="w-[168px] text-xs text-[#6E6E73] text-right tabular-nums">
                          {new Date(r.created_at).toLocaleString("ja-JP")}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs text-[#6E6E73] mt-1.5 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex items-center gap-2">
                        <PlatformIcon
                          platform={r.platform}
                          className="h-3.5 w-3.5 text-[#6E6E73] shrink-0"
                        />
                        <span className="shrink-0">{platformLabel}</span>
                        <span className="text-[#D1D5DB]">/</span>
                        <span className="truncate">{postAndCreatorText}</span>
                      </div>
                      <div className="shrink-0 w-[260px] flex items-center">
                        <div className="w-[92px]" />
                        <div
                          className="w-[168px] text-[11px] text-[#6E6E73] text-right tabular-nums"
                          title={supportIdLabel}
                        >
                          {supportIdLabel}
                        </div>
                      </div>
                    </div>

                    {showErr && r.error_message ? (
                      <div className="mt-1">
                        <div
                          className={`text-[11px] ${
                            String(r.status || "").toLowerCase() === "failed"
                              ? "text-red-700"
                              : "text-amber-800"
                          } max-h-[32px] overflow-hidden`}
                          title={r.error_message}
                        >
                          {String(r.error_message)}
                        </div>
                        {impact ? (
                          <div
                            className="mt-0.5 text-[11px] text-[#6B7280]"
                            title={impact}
                          >
                            影響: {impact}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
