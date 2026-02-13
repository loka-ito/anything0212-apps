"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
import { ExternalLink, X } from "lucide-react";
import { formatInt } from "@/utils/creatorFormatters";

const JUDGEMENT_LABELS = {
  unreviewed: "未判定",
  ok: "OK",
  ng: "NG",
  hold: "保留",
};

function normalizeCreator(input) {
  if (!input) return null;
  const base =
    input?.creator && typeof input.creator === "object"
      ? { ...input.creator, ...input }
      : { ...input };

  const id = base?.creatorId ?? base?.creator_id ?? base?.id ?? null;

  return {
    ...base,
    id: id != null ? String(id) : base?.id,
  };
}

function buildProfileUrl(platformRaw, usernameRaw) {
  const platform = String(platformRaw || "").toLowerCase();
  const username = String(usernameRaw || "").trim();
  if (!platform || !username) return "";

  switch (platform) {
    case "instagram":
      return `https://www.instagram.com/${username}/`;
    case "tiktok":
      return `https://www.tiktok.com/@${username}`;
    case "youtube":
      return `https://www.youtube.com/@${encodeURIComponent(username)}`;
    case "x":
      return `https://x.com/${username}`;
    default:
      return "";
  }
}

export default function SharedCreatorDrawer({
  creator,
  publicToken,
  onClose,
  onChangeJudgement,
  showToast,
}) {
  const ANIMATION_MS = 220;

  const queryClient = useQueryClient();

  const normalizedCreator = useMemo(() => normalizeCreator(creator), [creator]);

  const [isOpenAnim, setIsOpenAnim] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const requestClose = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    setIsOpenAnim(false);

    if (typeof window === "undefined") {
      if (typeof onClose === "function") onClose();
      return;
    }

    window.setTimeout(() => {
      if (typeof onClose === "function") onClose();
    }, ANIMATION_MS);
  }, [isClosing, onClose]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!normalizedCreator) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") requestClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [normalizedCreator, requestClose]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!normalizedCreator) return;

    setIsClosing(false);
    setIsOpenAnim(false);

    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setIsOpenAnim(true));
    });

    return () => window.cancelAnimationFrame(raf);
  }, [normalizedCreator]);

  const currentJudgement = useMemo(() => {
    const raw =
      normalizedCreator?.judgementStatus ||
      normalizedCreator?.status ||
      "unreviewed";

    const normalized = String(raw || "unreviewed")
      .trim()
      .toLowerCase();

    if (normalized in JUDGEMENT_LABELS) return normalized;
    return "unreviewed";
  }, [normalizedCreator?.judgementStatus, normalizedCreator?.status]);

  const profileUrl = useMemo(() => {
    return buildProfileUrl(
      normalizedCreator?.platform,
      normalizedCreator?.username,
    );
  }, [normalizedCreator?.platform, normalizedCreator?.username]);

  // judgement note
  const initialNote = useMemo(() => {
    return String(
      normalizedCreator?.judgementNote ?? normalizedCreator?.note ?? "",
    );
  }, [normalizedCreator?.judgementNote, normalizedCreator?.note]);

  const [noteDraft, setNoteDraft] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const latestSavedRef = useRef("");

  useEffect(() => {
    setNoteDraft(initialNote);
    setSavedNote(initialNote);
    latestSavedRef.current = initialNote;
  }, [initialNote, normalizedCreator?.id]);

  const isDirty = noteDraft !== savedNote;

  const updateNoteMutation = useMutation({
    mutationFn: async ({ creatorId, note }) => {
      const token = String(publicToken || "").trim();
      if (!token) throw new Error("publicToken が不正です");

      const res = await apiFetch(
        `/api/share/lists/${encodeURIComponent(
          token,
        )}/creators/${encodeURIComponent(String(creatorId))}/note`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note }),
        },
      );

      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `メモ保存に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      return json.data;
    },
    onSuccess: async (data) => {
      const next = String(data?.note ?? "");
      setSavedNote(next);
      latestSavedRef.current = next;
      // keep list + stats consistent
      await queryClient.invalidateQueries({
        queryKey: ["public-list-share"],
        exact: false,
      });
    },
    onError: (e) => {
      console.error(e);
      if (typeof showToast === "function") {
        showToast(e?.message || "メモ保存に失敗しました");
      }
    },
  });

  const saveNote = useCallback(async () => {
    const c = normalizedCreator;
    if (!c?.id) return;

    // allow empty string
    const next = String(noteDraft || "");

    // prevent double-submit
    if (updateNoteMutation.isPending) return;

    try {
      await updateNoteMutation.mutateAsync({ creatorId: c.id, note: next });
    } catch (_e) {
      // handled by onError
    }
  }, [normalizedCreator, noteDraft, updateNoteMutation]);

  const overlayClassName = useMemo(() => {
    const base =
      "absolute inset-0 bg-black/40 z-0 transition-opacity duration-200 ease-out";
    const state = isOpenAnim ? "opacity-100" : "opacity-0";
    return `${base} ${state}`;
  }, [isOpenAnim]);

  const drawerClassName = useMemo(() => {
    const base =
      "relative z-10 bg-white w-full md:w-[68%] max-w-[1040px] max-h-[100vh] overflow-auto border-l border-[#E5E7EB] shadow-xl transition-transform duration-200 ease-out";
    const state = isOpenAnim ? "translate-x-0" : "translate-x-full";
    return `${base} ${state}`;
  }, [isOpenAnim]);

  if (!normalizedCreator) return null;

  const canEditJudgement = typeof onChangeJudgement === "function";

  const followersLabel = formatInt(normalizedCreator.followersCount);
  const followsLabel = formatInt(normalizedCreator.followsCount);

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-end"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={overlayClassName}
        onClick={requestClose}
        aria-hidden="true"
      />

      <div className={drawerClassName} onClick={(e) => e.stopPropagation()}>
        {/* header */}
        <div className="p-4 border-b border-[#E5E7EB] bg-white flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm text-[#6B7280]">
              {String(normalizedCreator.platform || "").toUpperCase()}
            </div>
            <div className="text-lg font-semibold text-[#111827] truncate">
              @{normalizedCreator.username || "(unknown)"}
            </div>
            {normalizedCreator.fullName ? (
              <div className="text-sm text-[#4B5563] truncate">
                {normalizedCreator.fullName}
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {profileUrl ? (
              <a
                href={profileUrl}
                target="_blank"
                rel="noreferrer"
                className="h-9 px-3 rounded-md border border-[#D1D5DB] text-xs bg-white whitespace-nowrap flex items-center gap-1 hover:bg-[#F9FAFB]"
                title="プロフィールを開く"
              >
                <ExternalLink className="w-4 h-4" />
                <span>プロフィール</span>
              </a>
            ) : null}

            <button
              type="button"
              onClick={requestClose}
              className="h-9 w-9 rounded-md border border-[#D1D5DB] bg-white flex items-center justify-center hover:bg-[#F9FAFB]"
              aria-label="閉じる"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* body */}
        <div className="p-4">
          {/* basic stats */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-lg border border-[#E5E7EB] bg-white p-3">
              <div className="text-[11px] text-[#6B7280]">フォロワー</div>
              <div className="text-sm font-semibold text-[#111827]">
                {followersLabel}
              </div>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-white p-3">
              <div className="text-[11px] text-[#6B7280]">フォロー</div>
              <div className="text-sm font-semibold text-[#111827]">
                {followsLabel}
              </div>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-white p-3">
              <div className="text-[11px] text-[#6B7280]">FF比</div>
              <div className="text-sm font-semibold text-[#111827]">
                {normalizedCreator.ffRatio != null
                  ? String(normalizedCreator.ffRatio)
                  : "—"}
              </div>
            </div>
          </div>

          {normalizedCreator.bio ? (
            <div className="mt-4 rounded-lg border border-[#E5E7EB] bg-white p-3">
              <div className="text-[11px] text-[#6B7280] mb-1">Bio</div>
              <div className="text-sm text-[#111827] whitespace-pre-wrap break-words">
                {normalizedCreator.bio}
              </div>
            </div>
          ) : null}

          {/* judgement controls */}
          <div className="mt-6">
            <div className="text-xs font-semibold text-[#4B5563] mb-2">
              このリストの判定
            </div>

            {canEditJudgement ? (
              <div className="inline-flex rounded-full border border-[#D1D5DB] overflow-hidden">
                {Object.entries(JUDGEMENT_LABELS).map(([key, label]) => {
                  const isActive = key === currentJudgement;
                  const activeClass = isActive
                    ? "bg-[#111827] text-white"
                    : "bg-white text-[#6B7280] hover:bg-[#F3F4F6]";

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        if (key === currentJudgement) return;
                        onChangeJudgement(normalizedCreator.id, key);
                      }}
                      className={`px-3 py-1 text-[12px] ${activeClass}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-sm text-[#111827]">
                {JUDGEMENT_LABELS[currentJudgement] || "未判定"}
              </div>
            )}

            {/* judgement note (latest only) */}
            <div className="mt-4">
              <div className="text-xs font-semibold text-[#4B5563] mb-2">
                判定理由メモ（最新のみ）
              </div>

              <textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onBlur={() => {
                  if (!isDirty) return;
                  saveNote();
                }}
                placeholder="判定の理由や補足を書いてください（共有URL保持者なら誰でも編集できます）"
                className="w-full min-h-[120px] border border-[#D1D5DB] rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#4F46E5]"
              />

              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="text-[11px] text-[#6B7280]">
                  {updateNoteMutation.isPending
                    ? "保存中…"
                    : isDirty
                      ? "未保存"
                      : "保存済み"}
                </div>

                <button
                  type="button"
                  onClick={saveNote}
                  disabled={!isDirty || updateNoteMutation.isPending}
                  className={`h-9 px-3 rounded-md border text-xs whitespace-nowrap flex items-center justify-center ${
                    !isDirty || updateNoteMutation.isPending
                      ? "border-[#E5E7EB] text-[#9CA3AF] bg-[#F9FAFB]"
                      : "border-[#111827] text-[#111827] bg-white hover:bg-[#F9FAFB]"
                  }`}
                >
                  保存
                </button>
              </div>
            </div>
          </div>

          {/* intentionally NO admin area / archive / similar-register */}
          <div className="mt-6 text-[11px] text-[#9CA3AF]">
            共有ページでは、リスト/ラベル/管理用ノートやアーカイブ操作はできません。
          </div>
        </div>
      </div>
    </div>
  );
}
