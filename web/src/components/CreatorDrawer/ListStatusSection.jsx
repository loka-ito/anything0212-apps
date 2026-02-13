import { statusLabel } from "@/utils/creatorProfileFormatters";

export function ListStatusSection({
  creatorLists,
  availableLists,
  listsLoading,
  listsError,
  isOwnerLike,
  handleUpdateStatus,
  handleRemoveFromList,
  handleAddToList,

  // ✅ NEW: list judgement workspace で “このリスト” を即時同期するためのオプション
  contextListId = null,
  onChangeContextJudgement = null,
}) {
  const contextIdStr =
    contextListId != null && String(contextListId).trim()
      ? String(contextListId).trim()
      : null;

  const canUseContextOverride =
    Boolean(contextIdStr) && typeof onChangeContextJudgement === "function";

  return (
    <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4">
      <div className="text-xs font-semibold text-[#6E6E73] mb-2">
        判定ステータス（所属リストごと）
      </div>

      {listsLoading ? (
        <div className="text-xs text-[#6B7280]">読み込み中...</div>
      ) : listsError ? (
        <div className="text-xs text-red-600">取得に失敗しました</div>
      ) : (creatorLists || []).length === 0 ? (
        <div className="text-xs text-[#6B7280]">
          まだどのリストにも追加されていません。
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {(creatorLists || []).map((l) => {
            const st = String(l.status || "unreviewed").toLowerCase();

            const listIdStr =
              l?.listId != null && String(l.listId).trim()
                ? String(l.listId).trim()
                : "";

            // ✅ “今見ているリスト” の行だけ、page.jsx の handler に流す（即時反映）
            const isContextRow =
              canUseContextOverride && listIdStr && listIdStr === contextIdStr;

            return (
              <div key={l.listId} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== "undefined") {
                      window.open(`/lists/${l.listId}`, "_blank");
                    }
                  }}
                  className="flex-1 text-left text-xs text-[#111827] hover:underline truncate"
                  title={l.name}
                >
                  {l.name}
                </button>

                {isOwnerLike ? (
                  <select
                    value={st}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (isContextRow) {
                        // ✅ list judgement workspace: optimisticUpdates へ
                        onChangeContextJudgement(next);
                        return;
                      }
                      // ✅ 従来の挙動（他リストの判定変更）
                      handleUpdateStatus(l.listId, next);
                    }}
                    className="text-[11px] border border-[#D1D1D6] rounded-lg px-2 py-1 bg-white text-[#1C1C1E]"
                    title={
                      isContextRow ? "このリストの判定（一覧に即時反映）" : ""
                    }
                  >
                    <option value="unreviewed">未判定</option>
                    <option value="ok">OK</option>
                    <option value="ng">NG</option>
                    <option value="hold">保留</option>
                  </select>
                ) : (
                  <span className="text-[11px] text-[#6B7280] whitespace-nowrap">
                    {statusLabel(st)}
                  </span>
                )}

                {isOwnerLike ? (
                  <button
                    type="button"
                    onClick={() => handleRemoveFromList(l.listId)}
                    className="text-[11px] text-[#DC2626] hover:underline whitespace-nowrap"
                  >
                    除外
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {isOwnerLike ? (
        <div className="mt-3">
          <div className="text-[11px] text-[#6E6E73] mb-1">リストに追加</div>
          {listsLoading ? (
            <div className="text-[11px] text-[#6B7280]">読み込み中...</div>
          ) : listsError ? (
            <div className="text-[11px] text-red-600">取得に失敗しました</div>
          ) : availableLists.length === 0 ? (
            <div className="text-[11px] text-[#6B7280]">
              追加可能なリストがありません。
            </div>
          ) : (
            <select
              defaultValue=""
              onChange={(e) => {
                const value = e.target.value;
                if (!value) return;
                handleAddToList(Number(value));
                e.target.value = "";
              }}
              className="w-full border border-[#D1D1D6] rounded-lg px-3 py-2 text-[11px] bg-white text-[#1C1C1E]"
            >
              <option value="">リストを選択...</option>
              {availableLists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
        </div>
      ) : null}
    </div>
  );
}
