"use client";

import { X } from "lucide-react";

const DEFAULT_Z = "z-[100002]";

export default function BulkActionModal({
  open,
  onClose,
  mode = "confirm", // "confirm" | "input"
  title,
  message,
  inputValue = "",
  onInputChange,
  inputLabel,
  inputPlaceholder,
  confirmLabel = "実行",
  isPending = false,
  onConfirm,
}) {
  if (!open) return null;

  const canConfirm = mode === "input" ? String(inputValue || "").trim() : true;

  return (
    <div
      className={`fixed inset-0 ${DEFAULT_Z} flex items-center justify-center bg-black/35 backdrop-blur-[1px] px-4`}
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[520px] rounded-2xl bg-white shadow-[0_16px_40px_rgba(0,0,0,0.16)] border border-[#D2D2D7] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#E5E7EB] bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
          <div className="text-[15px] font-semibold text-[#1D1D1F]">
            {title || "確認"}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 inline-flex items-center justify-center rounded-[10px] border border-[#D2D2D7] bg-white text-[#6E6E73] hover:bg-[#F5F5F7] disabled:opacity-50"
            aria-label="閉じる"
            disabled={isPending}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          {message ? (
            <div className="text-sm text-[#3C3C43] whitespace-pre-wrap leading-6">
              {message}
            </div>
          ) : null}

          {mode === "input" ? (
            <div className="mt-3">
              <label className="block text-xs text-[#6E6E73] mb-1.5">
                {inputLabel || "入力"}
              </label>
              <input
                type="text"
                value={inputValue}
                onChange={(e) => {
                  if (typeof onInputChange === "function") {
                    onInputChange(e.target.value);
                  }
                }}
                placeholder={inputPlaceholder || ""}
                disabled={isPending}
                className="w-full h-10 px-3 text-sm border border-[#D2D2D7] rounded-[10px] bg-white text-[#1D1D1F] focus:outline-none focus:ring-2 focus:ring-[#BFDBFE] focus:border-[#93C5FD] disabled:bg-[#F9FAFB] disabled:text-[#6E6E73]"
                autoFocus
              />
            </div>
          ) : null}
        </div>

        <div className="px-5 py-4 border-t border-[#E5E7EB] flex justify-end gap-2 bg-[#FCFCFD]">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="h-9 px-4 rounded-[10px] border border-[#D2D2D7] text-sm text-[#3C3C43] bg-white hover:bg-[#F5F5F7] disabled:opacity-50"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={() => {
              if (isPending) return;
              if (!canConfirm) return;
              if (typeof onConfirm === "function") {
                onConfirm();
              }
            }}
            disabled={isPending || !canConfirm}
            className="h-9 px-4 rounded-[10px] bg-[#007AFF] text-white text-sm font-medium hover:bg-[#006BE6] disabled:bg-[#93C5FD] disabled:cursor-not-allowed"
          >
            {isPending ? "処理中…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
