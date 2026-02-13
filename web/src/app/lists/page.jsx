"use client";

import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";
import { ChevronRight, Plus } from "lucide-react";
import useUser from "@/utils/useUser";
import { isOwnerUserId } from "@/utils/ownerAllowlist";
import { HeaderBar } from "@/components/HeaderBar";
import { showAlertDialog, showPromptDialog } from "@/utils/showConfirmDialog";

export default function ListsIndexPage() {
  // NOTE: Sidebar + main left padding are provided by AppShell (root layout).
  const workspaceId = getStoredWorkspaceId();
  const { data: currentUser } = useUser();
  const isOwnerLike = currentUser?.id ? isOwnerUserId(currentUser.id) : false;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["lists", workspaceId || "none", { page: 1, pageSize: 50 }],
    queryFn: async () => {
      const res = await apiFetch(
        `/api/lists?page=1&pageSize=50&sort=updated_desc`,
      );
      if (!res.ok) {
        throw new Error(
          `リストの取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json();
      if (!json.success) {
        throw new Error(json.error?.message || "リストの取得に失敗しました");
      }
      return json.data;
    },
  });

  const items = data?.items || [];
  const listCount = Array.isArray(items) ? items.length : 0;

  const handleCreateList = async () => {
    if (!isOwnerLike) return;
    const name = await showPromptDialog({
      title: "新しいリストを作成",
      message: "新しいリスト名を入力してください",
      placeholder: "リスト名",
      confirmLabel: "作成",
      cancelLabel: "キャンセル",
    });
    if (!name) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      const res = await apiFetch("/api/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `リストの作成に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const id = json.data?.id;
      if (id && typeof window !== "undefined") {
        window.location.href = `/lists/${id}`;
      } else {
        refetch();
      }
    } catch (e) {
      console.error(e);
      await showAlertDialog({
        title: "リスト作成エラー",
        message: e.message || "リストの作成に失敗しました",
      });
    }
  };

  return (
    <>
      <HeaderBar className="bg-[#F5F5F7] z-[70]" paddingClassName="px-0">
        <div className="h-[56px] bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80 flex items-center justify-between px-10 border-b border-[#E5E7EB]">
          <div className="flex items-center">
            <span className="text-[#1D1D1F] text-sm font-semibold">リスト</span>
            <span className="text-[#86868B] text-sm font-medium ml-1">
              ({listCount})
            </span>
          </div>
          {isOwnerLike ? (
            <button
              type="button"
              onClick={handleCreateList}
              className="h-8 inline-flex items-center justify-center gap-1.5 px-3 rounded-[10px] bg-[#007AFF] text-white text-sm font-medium hover:bg-[#006BE6] transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>新しいリストを作成</span>
            </button>
          ) : null}
        </div>
      </HeaderBar>

      <div className="w-full max-w-none h-[calc(100vh-var(--header-height))] min-h-0 flex flex-col overflow-hidden bg-[#F5F5F7] relative">
        <div className="flex-1 min-h-0 overflow-auto bg-[#F5F5F7]">
          <div className="px-4 sm:px-6 lg:px-10 py-6 pb-6">
            {isLoading ? (
              <div className="rounded-2xl border border-[#D2D2D7] bg-white px-4 py-4 text-sm text-[#6E6E73] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                リストを読み込み中...
              </div>
            ) : error ? (
              <div className="rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-4 text-sm text-[#B91C1C]">
                {(error && error.message) || "リストの取得に失敗しました"}
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-[#D2D2D7] bg-white px-5 py-8 text-sm text-[#6E6E73] text-center shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                リストがまだありません。
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-5">
                {items.map((list) => {
                  const updatedLabel = list.updatedAt
                    ? new Date(list.updatedAt).toLocaleString("ja-JP")
                    : "";
                  const total = list.creatorCount || 0;
                  const ok = list.okCount || 0;
                  const ng = list.ngCount || 0;
                  const hold = list.holdCount || 0;
                  const unreviewed = list.unreviewedCount || 0;
                  return (
                    <button
                      key={list.id}
                      type="button"
                      onClick={() => {
                        if (typeof window !== "undefined") {
                          window.location.href = `/lists/${list.id}`;
                        }
                      }}
                      className="group rounded-2xl border border-[#D2D2D7] bg-white p-4 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all hover:-translate-y-[1px] hover:shadow-[0_10px_28px_rgba(15,23,42,0.10)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-base font-semibold text-[#1D1D1F] truncate">
                            {list.name}
                          </div>
                          {list.description ? (
                            <div className="mt-1 text-xs text-[#6E6E73] line-clamp-2">
                              {list.description}
                            </div>
                          ) : null}
                        </div>
                        <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-[#9CA3AF] group-hover:text-[#6E6E73]" />
                      </div>

                      <div className="mt-3 grid grid-cols-5 gap-2 text-center">
                        <div className="rounded-[10px] border border-[#E5E7EB] bg-[#FCFCFD] px-1 py-2">
                          <div className="text-sm font-semibold text-[#1D1D1F] tabular-nums">
                            {total}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                            合計
                          </div>
                        </div>
                        <div className="rounded-[10px] border border-[#E5E7EB] bg-[#F7FFF9] px-1 py-2">
                          <div className="text-sm font-semibold text-[#16A34A] tabular-nums">
                            {ok}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                            OK
                          </div>
                        </div>
                        <div className="rounded-[10px] border border-[#E5E7EB] bg-[#FFF7F7] px-1 py-2">
                          <div className="text-sm font-semibold text-[#DC2626] tabular-nums">
                            {ng}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                            NG
                          </div>
                        </div>
                        <div className="rounded-[10px] border border-[#E5E7EB] bg-[#FFF9F3] px-1 py-2">
                          <div className="text-sm font-semibold text-[#D97706] tabular-nums">
                            {hold}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                            保留
                          </div>
                        </div>
                        <div className="rounded-[10px] border border-[#E5E7EB] bg-[#FCFCFD] px-1 py-2">
                          <div className="text-sm font-semibold text-[#6E6E73] tabular-nums">
                            {unreviewed}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                            未判定
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 text-[11px] text-[#9CA3AF] tabular-nums">
                        {updatedLabel && `最終更新: ${updatedLabel}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
