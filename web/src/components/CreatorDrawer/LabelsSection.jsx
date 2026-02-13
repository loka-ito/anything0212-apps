export function LabelsSection({
  labelsSorted,
  isOwnerLike,
  removeLabelsMutation,
  labelInput,
  setLabelInput,
  addLabel,
  addLabelsMutation,
}) {
  return (
    <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4">
      <div className="text-xs font-semibold text-[#6E6E73] mb-2">ラベル</div>

      {labelsSorted.length === 0 ? (
        <div className="text-xs text-[#6E6E73]">ラベルはまだありません。</div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {labelsSorted.map((lb) => (
            <span
              key={lb}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E8F2FF] text-[11px] text-[#007AFF]"
            >
              {lb}
              {isOwnerLike ? (
                <button
                  type="button"
                  onClick={() => removeLabelsMutation.mutate([lb])}
                  className="text-[#007AFF] hover:text-[#1C1C1E]"
                  title="削除"
                >
                  ×
                </button>
              ) : null}
            </span>
          ))}
        </div>
      )}

      {isOwnerLike ? (
        <div className="mt-2 flex items-center gap-2">
          <input
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addLabel();
              }
            }}
            placeholder="ラベルを追加…"
            className="flex-1 border border-[#D1D1D6] rounded-lg px-3 py-2 text-[11px] bg-white"
          />
          <button
            type="button"
            onClick={addLabel}
            disabled={addLabelsMutation.isPending}
            className="px-3 py-2 rounded-lg border border-[#007AFF] bg-[#007AFF] text-white text-[11px] hover:bg-[#0A84FF] disabled:opacity-60"
          >
            追加
          </button>
        </div>
      ) : null}
    </div>
  );
}
