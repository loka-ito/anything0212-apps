"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";
import {
  ChevronRight,
  ArrowLeft,
  ExternalLink,
  Heart,
  MessageCircle,
  PlayCircle,
} from "lucide-react";
import useUser from "@/utils/useUser";
import { isOwnerUserId } from "@/utils/ownerAllowlist";
import { downloadCsv } from "@/utils/downloadCsv";
import { showAlertDialog } from "@/utils/showConfirmDialog";
import localizeErrorMessageJa from "@/utils/localizeErrorMessageJa";

export default function SourceDetailPage({ params: { id } }) {
  // NOTE: Sidebar + main left padding are provided by AppShell (root layout).
  const workspaceId = getStoredWorkspaceId();
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [sort, setSort] = useState("post_date_desc");
  const [selectedPost, setSelectedPost] = useState(null);

  const runId = Number(id);

  // NEW: creatorId filter (used by Creator drawer "すべて見る")
  const [creatorIdFilter, setCreatorIdFilter] = useState(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const raw = sp.get("creatorId");
    const n = raw ? Number(raw) : null;
    if (n && Number.isFinite(n) && n > 0) {
      setCreatorIdFilter(Math.trunc(n));
    } else {
      setCreatorIdFilter(null);
    }
    setPage(1);
  }, [id]);

  const { data: currentUser } = useUser();
  const isOwnerLike = currentUser?.id ? isOwnerUserId(currentUser.id) : false;

  const {
    data: detailData,
    isLoading: detailLoading,
    error: detailError,
  } = useQuery({
    queryKey: ["source", workspaceId || "none", runId],
    queryFn: async () => {
      const res = await apiFetch(`/api/sources/${runId}`);
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          json?.error?.message ||
          json?.message ||
          `Source の取得に失敗しました: [${res.status}] ${res.statusText}`;
        throw new Error(
          localizeErrorMessageJa(msg, { fallbackGeneric: true }) ||
            "Source の取得に失敗しました",
        );
      }
      if (!json?.success) {
        throw new Error(
          localizeErrorMessageJa(
            json?.error?.message || json?.message || "Source の取得に失敗しました",
            { fallbackGeneric: true },
          ) || "Source の取得に失敗しました",
        );
      }
      return json.data;
    },
    enabled: !!runId,
    // NOTE: This page was "flash then disappear" due to automatic refetch/remount behavior.
    // We keep refetching when queryKey changes (sort/page/etc), but disable background refetch.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    staleTime: Infinity,
  });

  const {
    data: contentsData,
    isLoading: contentsLoading,
    error: contentsError,
  } = useQuery({
    queryKey: [
      "source-contents",
      workspaceId || "none",
      {
        runId,
        page,
        pageSize,
        includeDeleted,
        sort,
        creatorId: creatorIdFilter,
      },
    ],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      params.set("sort", sort);
      if (includeDeleted) params.set("include_deleted", "true");
      if (creatorIdFilter) params.set("creatorId", String(creatorIdFilter));

      const res = await apiFetch(
        `/api/sources/${runId}/contents?${params.toString()}`,
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          json?.error?.message ||
          json?.message ||
          `Source コンテンツの取得に失敗しました: [${res.status}] ${res.statusText}`;
        throw new Error(
          localizeErrorMessageJa(msg, { fallbackGeneric: true }) ||
            "Source コンテンツの取得に失敗しました",
        );
      }
      if (!json?.success) {
        throw new Error(
          localizeErrorMessageJa(
            json?.error?.message ||
              json?.message ||
              "Source コンテンツの取得に失敗しました",
            { fallbackGeneric: true },
          ) || "Source コンテンツの取得に失敗しました",
        );
      }
      return json.data;
    },
    enabled: !!runId,
    // NOTE: disable auto refetch to avoid the list briefly showing then clearing.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    staleTime: Infinity,
  });

  const source = detailData?.source || null;
  const items = contentsData?.items || [];
  const total = contentsData?.total || 0;
  const totalPages = total > 0 ? Math.ceil(total / pageSize) : 1;
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = total === 0 ? 0 : Math.min(page * pageSize, total);

  const handleDownloadCsv = async () => {
    if (!isOwnerLike || !runId) return;

    const params = new URLSearchParams();
    if (includeDeleted) {
      params.set("include_deleted", "true");
    }
    if (sort) {
      params.set("sort", sort);
    }

    const query = params.toString();
    const url = query
      ? `/api/sources/${runId}/export?${query}`
      : `/api/sources/${runId}/export`;

    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const timestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
      now.getDate(),
    )}_${pad(now.getHours())}${pad(now.getMinutes())}`;

    const flags = [];
    if (includeDeleted) {
      flags.push("deleted-1");
    }
    if (sort && sort !== "post_date_desc") {
      flags.push(`sort-${sort}`);
    }
    const suffix = flags.length ? `_${flags.join("_")}` : "";

    const filename = `ulka_source_${runId}_${timestamp}${suffix}.csv`;

    try {
      await downloadCsv(url, filename);
    } catch (e) {
      await showAlertDialog({
        title: "CSVダウンロードエラー",
        message: e?.message || "CSVのダウンロードに失敗しました",
      });
    }
  };

  const renderStatusBadge = (status) => {
    const value = (status || "succeeded").toLowerCase();
    if (value === "running") {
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
    <>
      <div className="w-full max-w-none bg-[#F2F2F7] px-4 sm:px-6 lg:px-10 py-6 min-h-[calc(100vh-var(--header-height))]">
        <div className="mx-auto max-w-6xl">
          <div className="mb-3 flex items-center gap-2 text-sm text-[#6E6E73]">
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.history.back();
                }
              }}
              className="inline-flex items-center gap-1 text-[#1C1C1E] hover:text-black"
            >
              <ArrowLeft className="w-4 h-4" />
              戻る
            </button>
            <span>/ ソース詳細</span>
          </div>

          <h1 className="text-2xl font-semibold text-[#1C1C1E] mb-1">
            ソース詳細
          </h1>
          <p className="text-sm text-[#6E6E73] mb-4">
            この Source で取得されたコンテンツを確認できます。
          </p>

          {/* 概要カード */}
          <div className="mb-4 bg-white border border-[#E5E5EA] rounded-2xl shadow-sm p-4 text-sm text-[#1C1C1E]">
            <div className="mb-2 flex items-center justify-between gap-2">
              {creatorIdFilter ? (
                <div className="text-xs text-[#6E6E73]">
                  フィルタ: creator_id={creatorIdFilter}
                </div>
              ) : (
                <div />
              )}
              {isOwnerLike ? (
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1 px-3 py-2 text-[11px] rounded-xl border border-[#007AFF] text-[#007AFF] hover:bg-[#F5F9FF] whitespace-nowrap"
                >
                  CSVダウンロード
                </button>
              ) : null}
            </div>

            {detailLoading ? (
              <div className="text-[#6B7280]">概要を読み込み中...</div>
            ) : detailError ? (
              <div className="text-red-600">
                {detailError.message || "Source の取得に失敗しました"}
              </div>
            ) : !source ? (
              <div className="text-[#6B7280]">Source が見つかりません。</div>
            ) : (
              <>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-xs text-[#6B7280]">状態</div>
                  <div>{renderStatusBadge(source.status)}</div>
                </div>
                {source.status === "failed" && source.errorMessage ? (
                  <div className="mb-2 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded px-2 py-1">
                    <span className="font-medium mr-1">
                      このSourceは失敗しました。
                    </span>
                    <span title={source.errorMessage}>
                      {source.errorMessage.length > 120
                        ? `${source.errorMessage.slice(0, 117)}...`
                        : source.errorMessage}
                    </span>
                  </div>
                ) : null}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2 flex flex-col gap-1">
                    <div className="text-xs text-[#6B7280]">種別 / クエリ</div>
                    <div className="font-medium text-[#111827]">
                      {source.searchType || "-"}
                    </div>
                    <div className="text-xs text-[#4B5563] break-all">
                      {source.searchQuery || "-"}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#6B7280]">実行日</span>
                      <span>
                        {source.createdAt
                          ? new Date(source.createdAt).toLocaleString()
                          : "-"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#6B7280]">
                        プラットフォーム
                      </span>
                      <span>{source.platform || "-"}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#6B7280]">
                        コンテンツ件数
                      </span>
                      <span>{source.contentCount ?? 0}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#6B7280]">有効</span>
                      <span>{source.activeCount ?? 0}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#6B7280]">墓石</span>
                      <span>{source.tombstoneCount ?? 0}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#6B7280]">
                        Media Deleted
                      </span>
                      <span>{source.mediaDeletedCount ?? 0}</span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* コンテンツ一覧ヘッダ */}
          <div className="mb-2 flex flex-col md:flex-row md:items-center justify-between gap-2 text-sm">
            <div className="font-medium text-[#1C1C1E]">コンテンツ一覧</div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#6E6E73]">
              <label className="inline-flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={includeDeleted}
                  onChange={(e) => {
                    setPage(1);
                    setIncludeDeleted(e.target.checked);
                  }}
                  className="rounded border-[#D1D1D6] text-[#007AFF]"
                />
                削除済みも含める（墓石 / Media Deleted）
              </label>
              <div className="inline-flex items-center gap-1">
                <span>並び替え:</span>
                <select
                  value={sort}
                  onChange={(e) => {
                    setPage(1);
                    setSort(e.target.value);
                  }}
                  className="border border-[#D1D1D6] rounded-xl px-3 py-2 text-xs bg-white text-[#1C1C1E] outline-none focus:ring-2 focus:ring-[#007AFF]/30 focus:border-[#007AFF]"
                >
                  <option value="post_date_desc">投稿日（新しい順）</option>
                  <option value="likes_desc">いいね数（多い順）</option>
                  <option value="comments_desc">コメント数（多い順）</option>
                  <option value="views_desc">再生数（多い順）</option>
                </select>
              </div>
            </div>
          </div>

          {source?.status === "failed" ? (
            <p className="mb-2 text-xs text-[#B91C1C]">
              失敗したSourceのため、コンテンツが0件の場合があります。
            </p>
          ) : null}

          {/* コンテンツ一覧 */}
          <div className="bg-white border border-[#E5E5EA] rounded-2xl shadow-sm overflow-hidden">
            {contentsLoading ? (
              <div className="p-4 text-sm text-[#6E6E73]">
                コンテンツを読み込み中...
              </div>
            ) : contentsError ? (
              <div className="p-4 text-sm text-red-600">
                {contentsError.message || "コンテンツの取得に失敗しました"}
              </div>
            ) : items.length === 0 ? (
              <div className="p-4 text-sm text-[#6E6E73]">
                コンテンツがありません。
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 p-3">
                  {items.map((it) => {
                    const img =
                      it.mediaStatus === "deleted"
                        ? null
                        : it.thumbnailUrl || null;
                    const hasTombstone = !!it.deletedAt;
                    const isMediaDeleted = it.mediaStatus === "deleted";
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => setSelectedPost(it)}
                        className="group bg-white border border-[#E5E5EA] rounded-2xl shadow-sm overflow-hidden text-left"
                      >
                        {img ? (
                          <img
                            src={img}
                            alt={it.postCaption || it.ownerUsername || "post"}
                            className="w-full h-[160px] object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-[160px] bg-[#F3F4F6] flex items-center justify-center text-[11px] text-[#9CA3AF]">
                            メディア未保存
                          </div>
                        )}
                        <div className="p-2 flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[#374151] truncate">
                              @{it.ownerUsername || "unknown"}
                            </span>
                            <span className="flex items-center gap-2 text-[#6B7280]">
                              <span className="inline-flex items-center gap-0.5">
                                <Heart className="w-3 h-3" />
                                {it.likesCount || 0}
                              </span>
                              <span className="inline-flex items-center gap-0.5">
                                <MessageCircle className="w-3 h-3" />
                                {it.commentsCount || 0}
                              </span>
                              <span className="inline-flex items-center gap-0.5">
                                <PlayCircle className="w-3 h-3" />
                                {it.playCount || 0}
                              </span>
                            </span>
                          </div>
                          {it.postDate ? (
                            <div className="text-[11px] text-[#6B7280]">
                              {new Date(it.postDate).toLocaleString()}
                            </div>
                          ) : null}
                          {it.postCaption ? (
                            <div className="text-[11px] text-[#6B7280] line-clamp-2">
                              {it.postCaption}
                            </div>
                          ) : null}
                          <div className="mt-1 flex flex-wrap gap-1">
                            {hasTombstone ? (
                              <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] bg-[#FEE2E2] text-[#B91C1C]">
                                Tombstone
                              </span>
                            ) : null}
                            {isMediaDeleted ? (
                              <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] bg-[#FEF3C7] text-[#92400E]">
                                Media Deleted
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </button>
                    );
                  })}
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

      {/* コンテンツモーダル（/contents のUIを簡易流用、破壊操作なし） */}
      {selectedPost ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setSelectedPost(null)}
          />
          <div className="relative bg-white w-[95vw] max-w-[960px] max-h-[90vh] overflow-auto border border-[#E5E5EA] rounded-2xl shadow-xl">
            <div className="flex items-center justify-between p-3 border-b border-[#E5E5EA]">
              <div className="flex items-center gap-2 text-sm text-[#1C1C1E] truncate">
                <span>@{selectedPost.ownerUsername || "unknown"}</span>
                {selectedPost.mediaStatus === "deleted" ? (
                  <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] bg-[#FEF3C7] text-[#92400E]">
                    Media Deleted
                  </span>
                ) : null}
                {selectedPost.deletedAt ? (
                  <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] bg-[#FEE2E2] text-[#B91C1C]">
                    Tombstone
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                className="p-2 hover:bg-[#F2F2F7] rounded-xl"
                aria-label="閉じる"
                title="閉じる"
              >
                <ChevronRight className="w-4 h-4 rotate-90" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-0">
              <div className="bg-black flex items-center justify-center">
                {selectedPost.mediaStatus !== "deleted" &&
                selectedPost.thumbnailUrl ? (
                  <img
                    src={selectedPost.thumbnailUrl}
                    alt={selectedPost.postCaption || "post"}
                    className="w-full h-full object-contain max-h-[70vh]"
                  />
                ) : (
                  <div className="w-full h-[300px] bg-[#111827] flex items-center justify-center text-sm text-[#D1D5DB]">
                    メディア未保存
                  </div>
                )}
              </div>
              <div className="p-4 flex flex-col gap-3">
                <div className="flex items-center gap-3 text-sm text-[#6B7280]">
                  <span className="inline-flex items-center gap-1">
                    <Heart className="w-4 h-4" />
                    {selectedPost.likesCount || 0}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MessageCircle className="w-4 h-4" />
                    {selectedPost.commentsCount || 0}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <PlayCircle className="w-4 h-4" />
                    {selectedPost.playCount || 0}
                  </span>
                </div>
                {selectedPost.postDate ? (
                  <div className="text-xs text-[#6B7280]">
                    投稿日: {new Date(selectedPost.postDate).toLocaleString()}
                  </div>
                ) : null}
                {selectedPost.postCaption ? (
                  <div className="text-sm text-[#111827] whitespace-pre-wrap break-words">
                    {selectedPost.postCaption}
                  </div>
                ) : null}
                <div className="mt-1 flex items-center gap-3">
                  {selectedPost.postUrl ? (
                    <a
                      href={selectedPost.postUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-sm text-[#2563EB] hover:underline"
                    >
                      投稿を開く <ExternalLink className="w-4 h-4" />
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
