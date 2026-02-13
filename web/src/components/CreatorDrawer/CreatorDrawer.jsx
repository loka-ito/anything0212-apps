import { useEffect, useState, useCallback, useMemo } from "react";
import { CreatorProfile } from "./CreatorProfile";
import { CreatorTabs } from "./CreatorTabs";

const JUDGEMENT_LABELS = {
  unreviewed: "未判定",
  ok: "OK",
  ng: "NG",
  hold: "保留",
};

function normalizeCreator(input) {
  if (!input) return null;

  // list row wrapper の可能性に備えて、creator ネストがあれば混ぜる
  const base =
    input?.creator && typeof input.creator === "object"
      ? { ...input.creator, ...input }
      : { ...input };

  const id =
    base?.creatorId ?? base?.creator_id ?? base?.id ?? input?.id ?? null;

  return {
    ...base,
    // hooks は creatorId を見たいので id を強制的に creatorId に寄せる
    id: id != null ? String(id) : base?.id,
  };
}

export function CreatorDrawer({
  creator,
  onClose,
  isOwnerLike,
  activeTab,
  onChangeTab,

  // ✅ judgement control (list page)
  enableJudgementControls = false,
  judgementValue,
  onChangeJudgement,

  // ✅ list context (optional)
  contextListId,

  // ✅ shared mode
  mode = "default", // "default" | "shared"
  publicToken,
}) {
  const ANIMATION_MS = 220;
  const [isOpenAnim, setIsOpenAnim] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const isShared = mode === "shared";

  const normalizedCreator = useMemo(() => normalizeCreator(creator), [creator]);

  const requestClose = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    setIsOpenAnim(false);

    if (typeof window === "undefined") {
      onClose();
      return;
    }

    window.setTimeout(() => {
      onClose();
    }, ANIMATION_MS);
  }, [isClosing, onClose]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!normalizedCreator) return;

    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;

      // If a post modal is open, let the modal handle Escape.
      if (document.body?.dataset?.ulkaPostModalOpen === "1") {
        return;
      }

      requestClose();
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
      typeof judgementValue === "string" && judgementValue.trim()
        ? judgementValue
        : normalizedCreator?.judgementStatus || normalizedCreator?.status;

    const normalized = String(raw || "unreviewed")
      .trim()
      .toLowerCase();
    if (normalized in JUDGEMENT_LABELS) return normalized;
    return "unreviewed";
  }, [
    judgementValue,
    normalizedCreator?.judgementStatus,
    normalizedCreator?.status,
  ]);

  const canEditJudgement =
    enableJudgementControls && typeof onChangeJudgement === "function";

  const overlayClassName = useMemo(() => {
    const base =
      "absolute inset-0 bg-black/30 backdrop-blur-[2px] z-0 transition-opacity duration-200 ease-out";
    const state = isOpenAnim ? "opacity-100" : "opacity-0";
    return `${base} ${state}`;
  }, [isOpenAnim]);

  const drawerClassName = useMemo(() => {
    const base =
      "relative z-10 bg-[#F2F2F7] w-full md:w-[74%] max-w-[1120px] max-h-[100vh] overflow-y-auto overflow-x-hidden border-l border-[#E5E5EA] shadow-2xl transition-transform duration-200 ease-out rounded-l-2xl";
    const state = isOpenAnim ? "translate-x-0" : "translate-x-full";
    return `${base} ${state}`;
  }, [isOpenAnim]);

  if (!normalizedCreator) return null;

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
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-0 md:gap-4">
          <CreatorProfile
            creator={normalizedCreator}
            isOwnerLike={isOwnerLike}
            // ✅ list page では「所属リストごとの判定」は出さない（安全）
            hideListStatusSection={Boolean(contextListId) || isShared}
            contextListId={contextListId}
            enableJudgementControls={enableJudgementControls}
            currentJudgement={currentJudgement}
            canEditJudgement={canEditJudgement}
            onChangeJudgement={onChangeJudgement}
            mode={mode}
            publicToken={publicToken}
          />
          <CreatorTabs
            creator={normalizedCreator}
            activeTab={activeTab}
            onChangeTab={onChangeTab}
            isOwnerLike={isOwnerLike}
            mode={mode}
            publicToken={publicToken}
          />
        </div>
      </div>
    </div>
  );
}
