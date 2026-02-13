import { useEffect, useState } from "react";

export default function ListBulkActionBar({
  selectedCount,
  onClearSelection,
  onBulkRemove,
  isOwnerLike,
  isPending,
}) {
  const ANIMATION_MS = 200;
  const [mounted, setMounted] = useState(selectedCount > 0);
  const [visible, setVisible] = useState(selectedCount > 0);

  useEffect(() => {
    let timeout = null;

    if (selectedCount > 0) {
      setMounted(true);
      requestAnimationFrame(() => setVisible(true));
      return () => {};
    }

    setVisible(false);
    timeout = setTimeout(() => setMounted(false), ANIMATION_MS);

    return () => {
      if (timeout) clearTimeout(timeout);
    };
  }, [selectedCount]);

  if (!mounted) return null;

  const panelClassName = `w-full h-[44px] rounded-[12px] border border-[#D2D2D7] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] flex items-center gap-3 pl-3 pr-2 transition-[opacity,transform] duration-200 ease-out ${
    visible
      ? "opacity-100 translate-y-0 pointer-events-auto"
      : "opacity-0 translate-y-1 pointer-events-none"
  }`;

  const buttonBase =
    "h-8 px-3 rounded-[10px] border text-xs font-medium bg-white whitespace-nowrap inline-flex items-center justify-center";

  const removeDisabled =
    !isOwnerLike || isPending || !selectedCount || selectedCount === 0;
  const clearDisabled = isPending || !selectedCount || selectedCount === 0;

  return (
    <div className="w-full">
      <div className={panelClassName} aria-hidden={selectedCount === 0}>
        <div className="flex-shrink-0 text-xs text-[#3C3C43] leading-none">
          <span className="font-semibold">{selectedCount}</span>
          <span className="text-[#6E6E73]">件 選択中</span>
        </div>

        <div className="ml-auto flex items-center flex-nowrap gap-2">
          <button
            type="button"
            onClick={onBulkRemove}
            disabled={removeDisabled}
            title={
              !isOwnerLike
                ? "この操作はオーナーのみ実行できます"
                : isPending
                  ? "処理中です"
                  : "このリストから解除"
            }
            className={`${buttonBase} border-[#F7C4C4] text-[#B42318] hover:bg-[#FFF1F1] disabled:opacity-50`}
          >
            {isPending ? "処理中…" : "このリストから解除"}
          </button>

          <button
            type="button"
            onClick={onClearSelection}
            disabled={clearDisabled}
            className={`${buttonBase} border-[#D2D2D7] text-[#3C3C43] hover:bg-[#F5F5F7] disabled:opacity-50`}
          >
            選択解除
          </button>
        </div>
      </div>
    </div>
  );
}
