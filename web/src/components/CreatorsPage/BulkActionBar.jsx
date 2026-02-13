import { useEffect, useState } from "react";

function CloseIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function BulkActionBar({
  selectedCount,
  onClearSelection,
  isOwnerLike,
  canShowBulkArchiveActions,
  canShowBulkRestore,
  onBulkRestore,
  onBulkArchive,
  onBulkAddLabels,
  onBulkRemoveLabels,
  onOpenAddToList,
  isPending,
}) {
  const ANIMATION_MS = 180;
  const [mounted, setMounted] = useState(selectedCount > 0);
  const [visible, setVisible] = useState(selectedCount > 0);

  useEffect(() => {
    let timer = null;
    if (selectedCount > 0) {
      setMounted(true);
      requestAnimationFrame(() => setVisible(true));
      return undefined;
    }
    setVisible(false);
    timer = setTimeout(() => setMounted(false), ANIMATION_MS);
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [selectedCount]);

  if (!mounted) return null;

  const buttonBase =
    "h-8 px-3 rounded-md border text-xs bg-white whitespace-nowrap flex items-center justify-center disabled:opacity-50";

  return (
    <div
      className={`w-full transition-[opacity,transform] duration-200 ease-out ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-1"
      }`}
      aria-hidden={selectedCount === 0}
    >
      <div className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFB] px-3 py-2">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <div className="text-sm font-semibold text-[#111827]">
              クリエイター
            </div>
            <div className="h-5 w-px bg-[#E5E7EB]" />
            <div className="inline-flex items-center gap-2 rounded-md bg-[#EAF2FF] px-3 h-8 text-[#2563EB] text-sm">
              <span>{selectedCount}件選択中</span>
              <button
                type="button"
                onClick={onClearSelection}
                className="inline-flex items-center justify-center text-[#2563EB] hover:text-[#1D4ED8]"
                aria-label="選択解除"
              >
                <CloseIcon />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClearSelection}
              className={`${buttonBase} border-[#D1D5DB] text-[#374151] hover:bg-[#F9FAFB]`}
            >
              選択解除
            </button>

            {isOwnerLike ? (
              <>
                {canShowBulkArchiveActions ? (
                  canShowBulkRestore ? (
                    <button
                      type="button"
                      onClick={onBulkRestore}
                      disabled={isPending || selectedCount === 0}
                      className={`${buttonBase} border-[#6B7280] text-[#111827] hover:bg-[#F9FAFB]`}
                    >
                      復元
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onBulkArchive}
                      disabled={isPending || selectedCount === 0}
                      className={`${buttonBase} border-[#6B7280] text-[#111827] hover:bg-[#F9FAFB]`}
                    >
                      アーカイブ
                    </button>
                  )
                ) : null}

                <button
                  type="button"
                  onClick={onBulkAddLabels}
                  disabled={isPending || selectedCount === 0}
                  className={`${buttonBase} border-[#4B5563] text-[#4B5563] hover:bg-[#F9FAFB]`}
                >
                  ラベル追加
                </button>

                <button
                  type="button"
                  onClick={onBulkRemoveLabels}
                  disabled={isPending || selectedCount === 0}
                  className={`${buttonBase} border-[#4B5563] text-[#4B5563] hover:bg-[#F9FAFB]`}
                >
                  ラベル削除
                </button>

                <button
                  type="button"
                  onClick={onOpenAddToList}
                  disabled={isPending || selectedCount === 0}
                  className={`${buttonBase} border-[#4F46E5] text-[#4F46E5] hover:bg-[#EEF2FF]`}
                >
                  リスト追加
                </button>
              </>
            ) : (
              <div className="text-xs text-[#6B7280]">
                一括操作はオーナーのみ
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
