"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";

export default function AddToListModal({
  open,
  onClose,
  creatorIds,
  isOwnerLike,
  onAdded,
}) {
  const qc = useQueryClient();
  const workspaceId = getStoredWorkspaceId();

  const [error, setError] = useState(null);

  const normalizedCreatorIds = useMemo(() => {
    const arr = Array.isArray(creatorIds) ? creatorIds : [];
    const ids = arr
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    return Array.from(new Set(ids));
  }, [creatorIds]);

  const selectedCount = normalizedCreatorIds.length;

  const { data: listsData, isLoading: listsLoading } = useQuery({
    queryKey: ["lists-all", workspaceId || "none", "modal"],
    enabled: open && isOwnerLike,
    queryFn: async () => {
      const res = await apiFetch(
        `/api/lists?page=1&pageSize=200&sort=updated_desc`,
      );
      if (!res.ok) {
        throw new Error(
          `リスト一覧の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json();
      if (!json.success) {
        throw new Error(
          json.error?.message || "リスト一覧の取得に失敗しました",
        );
      }
      return json.data;
    },
    staleTime: 30 * 1000,
  });

  const allLists = listsData?.items || [];

  const [selectedListId, setSelectedListId] = useState("");
  const selectedListIdNum = Number(selectedListId);
  const isSelectedListValid =
    !!selectedListId &&
    Number.isFinite(selectedListIdNum) &&
    selectedListIdNum > 0;

  const [newListName, setNewListName] = useState("");
  const [newListDescription, setNewListDescription] = useState("");

  // modal open 時に初期化
  useEffect(() => {
    if (!open) return;
    setError(null);
    setSelectedListId("");
    setNewListName("");
    setNewListDescription("");
  }, [open]);

  const createListMutation = useMutation({
    mutationFn: async ({ name, description }) => {
      const res = await apiFetch(`/api/lists`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `リスト作成に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      return json.data;
    },
    onSuccess: async (data) => {
      // ✅ lists一覧を使っている全UIの候補を更新
      await Promise.all([
        // このモーダルで使っているキー（workspaceId違いでも prefix で拾う）
        qc.invalidateQueries({ queryKey: ["lists-all"] }),
        // Creatorsページの list filter 候補が ["lists", workspaceId, ...] なのでこちらも更新
        qc.invalidateQueries({ queryKey: ["lists"] }),
      ]);

      const newId = data?.id;
      if (newId) {
        setSelectedListId(String(newId));
      }
    },
    onError: (e) => {
      console.error(e);
      setError(e?.message || "リスト作成に失敗しました");
    },
  });

  const addToListMutation = useMutation({
    mutationFn: async ({ listId, creatorIds: ids }) => {
      const res = await apiFetch(`/api/lists/${listId}/creators`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", creatorIds: ids }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `リストへの追加に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      return json.data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["creators"] }),
        qc.invalidateQueries({ queryKey: ["creator-lists"] }),

        // ✅ 既存：このモーダルの候補更新
        qc.invalidateQueries({ queryKey: ["lists-all"] }),

        // ✅ 追加：Creatorsページのリスト候補（フィルター）も更新
        // （新規作成が絡むケースで「リロードしないと出ない」を潰す）
        qc.invalidateQueries({ queryKey: ["lists"] }),
      ]);

      if (typeof onAdded === "function") {
        onAdded();
      }
      onClose();
    },
    onError: (e) => {
      console.error(e);
      setError(e?.message || "リストへの追加に失敗しました");
    },
  });

  const isBusy = createListMutation.isPending || addToListMutation.isPending;

  const handleCreateList = async () => {
    if (!isOwnerLike) return;
    setError(null);

    const name = String(newListName || "").trim();
    const description = String(newListDescription || "").trim();

    if (!name) {
      setError("リスト名を入力してください");
      return;
    }

    createListMutation.mutate({
      name,
      description: description ? description : null,
    });
  };

  const handleAdd = async () => {
    if (!isOwnerLike) return;
    setError(null);

    if (selectedCount === 0) {
      setError("追加するクリエイターが選択されていません");
      return;
    }

    if (!isSelectedListValid) {
      setError("追加先のリストを選択してください");
      return;
    }

    addToListMutation.mutate({
      listId: selectedListIdNum,
      creatorIds: normalizedCreatorIds,
    });
  };

  const canCreate =
    isOwnerLike && String(newListName || "").trim().length > 0 && !isBusy;

  const canAdd =
    isOwnerLike && isSelectedListValid && selectedCount > 0 && !isBusy;

  if (!open) return null;

  const title =
    selectedCount === 1
      ? "リストに追加（1件）"
      : `リストに追加（${selectedCount}件）`;

  return (
    <div className="fixed inset-0 z-[100002] flex items-center justify-center bg-black/35 backdrop-blur-[1px] px-4">
      <div className="w-full max-w-[760px] rounded-2xl border border-[#D2D2D7] bg-white shadow-[0_24px_64px_rgba(15,23,42,0.22)] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#E5E7EB] bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
          <div className="text-[15px] font-semibold text-[#1D1D1F]">
            {title}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 inline-flex items-center justify-center rounded-[10px] border border-[#D2D2D7] bg-white text-[#6E6E73] hover:bg-[#F5F5F7] disabled:opacity-50"
            aria-label="閉じる"
            disabled={isBusy}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          {!isOwnerLike ? (
            <div className="text-sm text-[#6E6E73]">
              この操作はオーナーのみ実行できます。
            </div>
          ) : null}

          {error ? (
            <div className="mt-3 rounded-[10px] border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-sm text-[#B91C1C]">
              {error}
            </div>
          ) : null}

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* left: 既存リスト */}
            <div>
              <div className="mb-2 text-xs font-semibold tracking-wide text-[#6E6E73]">
                既存リスト
              </div>
              <div className="max-h-[280px] overflow-auto rounded-xl border border-[#D2D2D7] bg-[#FCFCFD]">
                {listsLoading ? (
                  <div className="p-4 text-sm text-[#6E6E73]">
                    読み込み中...
                  </div>
                ) : allLists.length === 0 ? (
                  <div className="p-4 text-sm text-[#6E6E73]">
                    まだリストがありません。右側で新規作成してください。
                  </div>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {allLists.map((l) => {
                      const lid = String(l.id);
                      const checked = selectedListId === lid;
                      const meta = l.description ? l.description : "";
                      return (
                        <label
                          key={l.id}
                          className="flex cursor-pointer items-start gap-2.5 p-3.5 transition-colors hover:bg-[#F5F5F7]"
                        >
                          <input
                            type="radio"
                            name="list"
                            value={lid}
                            checked={checked}
                            onChange={() => setSelectedListId(lid)}
                            disabled={!isOwnerLike || isBusy}
                            className="mt-0.5 h-4 w-4 accent-[#007AFF]"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-[#1D1D1F]">
                              {l.name}
                            </div>
                            {meta ? (
                              <div className="truncate text-xs text-[#6E6E73]">
                                {meta}
                              </div>
                            ) : null}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleAdd}
                disabled={!canAdd}
                className="mt-3 h-10 w-full rounded-[10px] bg-[#007AFF] px-3 text-sm font-medium text-white hover:bg-[#006BE6] disabled:cursor-not-allowed disabled:bg-[#93C5FD]"
              >
                選択したリストに追加
              </button>
            </div>

            {/* right: 新規作成 */}
            <div>
              <div className="mb-2 text-xs font-semibold tracking-wide text-[#6E6E73]">
                新規リスト作成
              </div>
              <div className="rounded-xl border border-[#D2D2D7] bg-[#FCFCFD] p-3.5">
                <label className="block text-xs text-[#6E6E73]">リスト名</label>
                <input
                  type="text"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  placeholder="例: 今月候補"
                  disabled={!isOwnerLike || isBusy}
                  className="mt-1 h-10 w-full rounded-[10px] border border-[#D2D2D7] bg-white px-3 text-sm text-[#1D1D1F] focus:border-[#93C5FD] focus:outline-none focus:ring-2 focus:ring-[#BFDBFE]"
                />

                <label className="mt-3 block text-xs text-[#6E6E73]">
                  説明（任意）
                </label>
                <textarea
                  rows={3}
                  value={newListDescription}
                  onChange={(e) => setNewListDescription(e.target.value)}
                  placeholder="用途など"
                  disabled={!isOwnerLike || isBusy}
                  className="mt-1 w-full rounded-[10px] border border-[#D2D2D7] bg-white px-3 py-2 text-sm text-[#1D1D1F] focus:border-[#93C5FD] focus:outline-none focus:ring-2 focus:ring-[#BFDBFE]"
                />

                <button
                  type="button"
                  onClick={handleCreateList}
                  disabled={!canCreate}
                  className="mt-3 inline-flex h-10 items-center gap-2 rounded-[10px] border border-[#93C5FD] bg-white px-3 text-sm font-medium text-[#007AFF] hover:bg-[#F0F7FF] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>作成して選択する</span>
                </button>

                <div className="mt-2 text-[11px] leading-5 text-[#6E6E73]">
                  作成後、そのリストが自動で選択されます。左側の「選択したリストに追加」でそのまま追加できます。
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-[#E5E7EB] bg-[#FCFCFD] px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="h-9 rounded-[10px] border border-[#D2D2D7] bg-white px-4 text-sm text-[#3C3C43] hover:bg-[#F5F5F7] disabled:opacity-50"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
