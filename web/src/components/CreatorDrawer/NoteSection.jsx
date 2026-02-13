export function NoteSection({
  localNote,
  noteDirty,
  noteMutation,
  isOwnerLike,
  updateNote,
}) {
  const isSaving = Boolean(noteMutation?.isPending);

  return (
    <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="text-xs font-semibold text-[#6E6E73]">ノート</div>

        {isOwnerLike ? (
          <div className="text-[11px] text-[#6E6E73]">
            {isSaving ? "保存中…" : noteDirty ? "未保存" : "保存済み"}
          </div>
        ) : null}
      </div>

      <textarea
        value={localNote}
        onChange={(e) => {
          if (isOwnerLike && typeof updateNote === "function") {
            updateNote(e.target.value);
          }
        }}
        placeholder="自由にメモ（自動で保存されます）"
        className="w-full min-h-[90px] border border-[#D1D1D6] rounded-lg px-3 py-2 text-sm bg-white text-[#1C1C1E] placeholder:text-[#A1A1A6]"
        readOnly={!isOwnerLike}
      />
    </div>
  );
}
