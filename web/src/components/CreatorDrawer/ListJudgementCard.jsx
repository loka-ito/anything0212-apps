"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
import { showAlertDialog } from "@/utils/showConfirmDialog";

const JUDGEMENT_LABELS = {
  unreviewed: "未判定",
  ok: "OK",
  ng: "NG",
  hold: "保留",
};

export default function ListJudgementCard({
  listId,
  creatorId,
  judgementStatus,
  judgementNote,
  canEdit,
  onChangeJudgement,

  // ✅ shared mode support
  mode = "default", // "default" | "shared"
  publicToken,
}) {
  const queryClient = useQueryClient();

  const isShared = mode === "shared";

  const listIdStr = useMemo(() => String(listId || "").trim(), [listId]);
  const creatorIdStr = useMemo(
    () => String(creatorId || "").trim(),
    [creatorId],
  );
  const publicTokenStr = useMemo(
    () => String(publicToken || "").trim(),
    [publicToken],
  );

  const scopeKey = useMemo(() => {
    // reset memo state when the "scope" changes
    if (isShared) return `share:${publicTokenStr || "none"}`;
    return `list:${listIdStr || "none"}`;
  }, [isShared, publicTokenStr, listIdStr]);

  const currentJudgement = useMemo(() => {
    const raw = String(judgementStatus || "unreviewed")
      .trim()
      .toLowerCase();
    if (raw in JUDGEMENT_LABELS) return raw;
    return "unreviewed";
  }, [judgementStatus]);

  const initialNote = useMemo(() => {
    return typeof judgementNote === "string" ? judgementNote : "";
  }, [judgementNote]);

  const [noteDraft, setNoteDraft] = useState("");
  const lastSavedRef = useRef("");

  useEffect(() => {
    setNoteDraft(initialNote);
    lastSavedRef.current = initialNote;
  }, [initialNote, creatorIdStr, scopeKey]);

  const isDirty = noteDraft !== lastSavedRef.current;

  const noteMutation = useMutation({
    mutationFn: async ({ nextNote }) => {
      if (!creatorIdStr) throw new Error("creatorId が不正です");

      if (isShared) {
        if (!publicTokenStr) throw new Error("publicToken が不正です");

        const res = await apiFetch(
          `/api/share/lists/${encodeURIComponent(
            publicTokenStr,
          )}/creators/${encodeURIComponent(creatorIdStr)}/note`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ note: String(nextNote ?? "") }),
          },
        );

        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(
            json?.error?.message ||
              `判定理由メモの更新に失敗しました: [${res.status}] ${res.statusText}`,
          );
        }

        return json.data;
      }

      // default (workspace guarded list page)
      if (!listIdStr) throw new Error("listId が不正です");

      const res = await apiFetch(
        `/api/lists/${encodeURIComponent(listIdStr)}/creators`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_note",
            creatorId: creatorIdStr,
            note: String(nextNote ?? ""),
          }),
        },
      );

      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `判定理由メモの更新に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      return json.data;
    },
    onSuccess: async (data) => {
      const next = typeof data?.note === "string" ? data.note : noteDraft;
      lastSavedRef.current = next;
      setNoteDraft(next);

      if (isShared) {
        // shared list page
        await queryClient.invalidateQueries({
          queryKey: ["public-list-share"],
          exact: false,
        });
        return;
      }

      // list creators / list detail を同期（最小）
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["list-creators"],
          exact: false,
        }),
        queryClient.invalidateQueries({
          queryKey: ["list-detail"],
          exact: false,
        }),
      ]);
    },
    onError: (e) => {
      console.error(e);
      showAlertDialog({
        title: "保存エラー",
        message: e?.message || "判定理由メモの保存に失敗しました",
      });
    },
  });

  const handleBlur = useCallback(() => {
    if (!canEdit) return;
    if (!isDirty) return;
    if (noteMutation.isPending) return;

    // allow empty string
    const nextNote = String(noteDraft || "");
    noteMutation.mutate({ nextNote });
  }, [canEdit, isDirty, noteDraft, noteMutation]);

  const statusButtons = useMemo(() => {
    return Object.entries(JUDGEMENT_LABELS);
  }, []);

  const helperText = useMemo(() => {
    if (!canEdit) return "";
    if (noteMutation.isPending) return "保存中…";
    if (isDirty) return "未保存（フォーカスを外すと保存します）";
    return "保存済み";
  }, [canEdit, noteMutation.isPending, isDirty]);

  return (
    <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4">
      <div className="text-xs font-semibold text-[#6E6E73] mb-2">
        このリストの判定
      </div>

      {canEdit ? (
        <div className="inline-flex rounded-full border border-[#D1D1D6] bg-[#F2F2F7] p-0.5 overflow-hidden">
          {statusButtons.map(([key, label]) => {
            const isActive = key === currentJudgement;
            const activeClass = isActive
              ? "bg-white text-[#1C1C1E] shadow-sm"
              : "bg-transparent text-[#6E6E73] hover:bg-white/70";

            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  if (key === currentJudgement) return;
                  if (typeof onChangeJudgement === "function") {
                    onChangeJudgement(creatorIdStr, key);
                  }
                }}
                className={`px-3 py-1 text-[12px] rounded-full transition-colors ${activeClass}`}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="text-sm text-[#1C1C1E]">
          {JUDGEMENT_LABELS[currentJudgement] || "未判定"}
        </div>
      )}

      <div className="mt-3">
        <div className="text-[11px] font-semibold text-[#6E6E73] mb-1">
          判定理由メモ（最新のみ）
        </div>
        <textarea
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          onBlur={handleBlur}
          placeholder="判定の理由や補足を書いてください"
          disabled={!canEdit}
          className={`w-full min-h-[96px] border border-[#D1D1D6] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]/40 ${
            canEdit ? "bg-white text-[#1C1C1E]" : "bg-[#F2F2F7] text-[#6E6E73]"
          }`}
        />
        {canEdit ? (
          <div className="mt-1 text-[11px] text-[#6E6E73]">{helperText}</div>
        ) : null}
      </div>
    </div>
  );
}
