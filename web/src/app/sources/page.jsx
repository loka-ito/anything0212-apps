"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";
import { Calendar, Search as SearchIcon, Filter } from "lucide-react";
import localizeErrorMessageJa from "@/utils/localizeErrorMessageJa";

export default function SourcesPage() {
  // NOTE: Sidebar + main left padding are provided by AppShell (root layout).
  const workspaceId = getStoredWorkspaceId();

  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState("all");
  const [sort, setSort] = useState("executed_desc");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  useEffect(() => {
    const id = setTimeout(() => {
      setPage(1);
      setSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(id);
  }, [searchInput]);

  const { data, isLoading, error } = useQuery({
    queryKey: [
      "sources",
      workspaceId || "none",
      {
        page,
        pageSize,
        search,
        platform,
        sort,
        dateFrom,
        dateTo,
      },
    ],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      if (search) params.set("search", search);
      if (platform && platform !== "all") params.set("platform", platform);
      if (sort) params.set("sort", sort);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);

      const res = await apiFetch(`/api/sources?${params.toString()}`);
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          json?.error?.message ||
          json?.message ||
          `Source 一覧の取得に失敗しました: [${res.status}] ${res.statusText}`;
        throw new Error(
          localizeErrorMessageJa(msg, { fallbackGeneric: true }) ||
            "Source 一覧の取得に失敗しました",
        );
      }
      if (!json?.success) {
        throw new Error(
          localizeErrorMessageJa(
            json?.error?.message ||
              json?.message ||
              "Source 一覧の取得に失敗しました",
            { fallbackGeneric: true },
          ) || "Source 一覧の取得に失敗しました",
        );
      }
      return json.data;
    },
  });

  const items = data?.items || [];
  const total = data?.total || 0;
  const totalPages = total > 0 ? Math.ceil(total / pageSize) : 1;
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = total === 0 ? 0 : Math.min(page * pageSize, total);

  const renderStatus = (status) => {
    const value = (status || "saved").toLowerCase();
    if (value === "running" || value === "saving") {
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] bg-[#EFF6FF] text-[#1D4ED8]">
          実行中
        </span>
      );
    }
    if (value === "failed") {
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] bg-[#FEF2F2] text-[#B91C1C]">
          失敗
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] bg-[#ECFDF3] text-[#15803D]">
        成功
      </span>
    );
  };

  return (
    <div className="w-full max-w-none bg-[#F2F2F7] px-4 sm:px-6 lg:px-10 py-6 min-h-[calc(100vh-var(--header-height))]">
      <div className="mx-auto max-w-6xl">
        <div className="text-[12px] text-[#6E6E73] mb-2">
          ホーム / データ取得
        </div>
        <h1 className="text-2xl font-semibold text-[#1C1C1E] mb-1">
          データ取得
        </h1>
        <p className="text-sm text-[#6E6E73] mb-4">
          実行された Source（search_runs）の一覧を確認できます。
        </p>

        {/* フィルタ行 */}
        <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end">
          <div className="flex-1 flex flex-col gap-1">
            <label className="text-xs text-[#6E6E73] flex items-center gap-1">
              <SearchIcon className="w-3 h-3" /> 検索種別 / クエリ
            </label>
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
              }}
              placeholder="search_type / search_query で検索"
              className="w-full border border-[#D1D1D6] rounded-xl px-3 py-2 text-sm bg-white text-[#1C1C1E] outline-none focus:ring-2 focus:ring-[#007AFF]/30 focus:border-[#007AFF]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-[#6E6E73] flex items-center gap-1">
              <Filter className="w-3 h-3" /> プラットフォーム
            </label>
            <select
              value={platform}
              onChange={(e) => {
                setPage(1);
                setPlatform(e.target.value);
              }}
              className="border border-[#D1D1D6] rounded-xl px-3 py-2 text-sm bg-white text-[#1C1C1E] min-w-[160px] outline-none focus:ring-2 focus:ring-[#007AFF]/30 focus:border-[#007AFF]"
            >
              <option value="all">すべて</option>
              <option value="instagram">Instagram</option>
              <option value="tiktok">TikTok</option>
              <option value="youtube">YouTube</option>
              <option value="x">X</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-[#6E6E73] flex items-center gap-1">
              <Calendar className="w-3 h-3" /> 期間
            </label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setPage(1);
                  setDateFrom(e.target.value);
                }}
                className="border border-[#D1D1D6] rounded-xl px-3 py-2 text-sm bg-white text-[#1C1C1E] outline-none focus:ring-2 focus:ring-[#007AFF]/30 focus:border-[#007AFF]"
              />
              <span className="text-xs text-[#6E6E73]">〜</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setPage(1);
                  setDateTo(e.target.value);
                }}
                className="border border-[#D1D1D6] rounded-xl px-3 py-2 text-sm bg-white text-[#1C1C1E] outline-none focus:ring-2 focus:ring-[#007AFF]/30 focus:border-[#007AFF]"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-[#6E6E73] flex items-center gap-1">
              並び替え
            </label>
            <select
              value={sort}
              onChange={(e) => {
                setPage(1);
                setSort(e.target.value);
              }}
              className="border border-[#D1D1D6] rounded-xl px-3 py-2 text-sm bg-white text-[#1C1C1E] min-w-[200px] outline-none focus:ring-2 focus:ring-[#007AFF]/30 focus:border-[#007AFF]"
            >
              <option value="executed_desc">実行日（新しい順）</option>
              <option value="executed_asc">実行日（古い順）</option>
              <option value="content_count_desc">
                コンテンツ件数（多い順）
              </option>
            </select>
          </div>
        </div>

        {/* 一覧 */}
        <div className="bg-white border border-[#E5E5EA] shadow-sm rounded-2xl overflow-hidden">
          {isLoading ? (
            <div className="p-4 text-sm text-[#6E6E73]">
              Source を読み込み中...
            </div>
          ) : error ? (
            <div className="p-4 text-sm text-[#B91C1C]">
              {error.message || "Source の取得に失敗しました"}
            </div>
          ) : items.length === 0 ? (
            <div className="p-4 text-sm text-[#6E6E73]">
              該当する Source がありません。
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-[#F5F5F7] border-b border-[#E5E5EA]">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium text-[#6E6E73]">
                        種別 / クエリ
                      </th>
                      <th className="px-3 py-2 text-left font-medium text-[#6E6E73]">
                        プラットフォーム
                      </th>
                      <th className="px-3 py-2 text-left font-medium text-[#6E6E73]">
                        実行日
                      </th>
                      <th className="px-3 py-2 text-right font-medium text-[#6E6E73]">
                        コンテンツ件数
                      </th>
                      <th className="px-3 py-2 text-right font-medium text-[#6E6E73]">
                        結果件数
                      </th>
                      <th className="px-3 py-2 text-right font-medium text-[#6E6E73]">
                        Creator件数
                      </th>
                      <th className="px-3 py-2 text-left font-medium text-[#6E6E73]">
                        状態
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it) => {
                      const executedAt = it.createdAt
                        ? new Date(it.createdAt)
                        : null;
                      const executedLabel = executedAt
                        ? `${executedAt.toLocaleDateString()} ${executedAt.toLocaleTimeString()}`
                        : "-";
                      const platformLabel = it.platform
                        ? it.platform.toUpperCase()
                        : "-";
                      const sourceIdLabel =
                        it.sourceId === null || it.sourceId === undefined
                          ? "—"
                          : String(it.sourceId);
                      const runIdLabel = String(it.id);
                      const supportIdLabel = `${platformLabel} / Source:${sourceIdLabel} / Run:${runIdLabel}`;
                      return (
                        <tr
                          key={it.id}
                          className="border-b border-[#E5E5EA] hover:bg-[#F5F5F7] cursor-pointer"
                          onClick={() => {
                            if (typeof window !== "undefined") {
                              window.location.href = `/sources/${it.id}`;
                            }
                          }}
                        >
                          <td className="px-3 py-2 align-top">
                            <div className="font-medium text-[#1C1C1E] truncate max-w-[260px]">
                              {it.searchType || "-"}
                            </div>
                            <div className="text-xs text-[#6E6E73] truncate max-w-[260px]">
                              {it.searchQuery || "-"}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-[#1C1C1E] align-top">
                            <div>{platformLabel}</div>
                            <div
                              className="text-[11px] text-[#6E6E73]"
                              title={supportIdLabel}
                            >
                              {supportIdLabel}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-[#1C1C1E] align-top">
                            {executedLabel}
                          </td>
                          <td className="px-3 py-2 text-right text-[#1C1C1E] align-top">
                            {it.contentCount ?? 0}
                          </td>
                          <td className="px-3 py-2 text-right text-[#1C1C1E] align-top">
                            {it.resultsCount ?? 0}
                          </td>
                          <td className="px-3 py-2 text-right text-[#1C1C1E] align-top">
                            {it.creatorsCount ?? 0}
                          </td>
                          <td className="px-3 py-2 text-left align-top">
                            {renderStatus(it.status)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* ページネーション */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 px-3 py-2 border-t border-[#E5E5EA] bg-[#F5F5F7] text-xs text-[#6E6E73]">
                <div>
                  {total > 0 ? (
                    <span>
                      {total}件中 {from}〜{to}件を表示
                    </span>
                  ) : (
                    <span>0件</span>
                  )}
                </div>
                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
                    disabled={page <= 1}
                    className="inline-flex items-center px-3 py-1.5 border border-[#D1D1D6] rounded-xl disabled:opacity-50 disabled:cursor-not-allowed bg-white text-[#1C1C1E] hover:bg-[#F2F2F7] text-xs"
                  >
                    前へ
                  </button>
                  <span>
                    {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPage((prev) => (prev < totalPages ? prev + 1 : prev))
                    }
                    disabled={page >= totalPages}
                    className="inline-flex items-center px-3 py-1.5 border border-[#D1D1D6] rounded-xl disabled:opacity-50 disabled:cursor-not-allowed bg-white text-[#1C1C1E] hover:bg-[#F2F2F7] text-xs"
                  >
                    次へ
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
