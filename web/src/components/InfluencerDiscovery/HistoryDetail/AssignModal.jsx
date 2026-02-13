import { useState } from "react";
import { X } from "lucide-react";
import apiFetch from "@/utils/apiFetch";
import { showAlertDialog } from "@/utils/showConfirmDialog";

export function AssignModal({
  onClose,
  masters,
  assigned,
  loading,
  error,
  onSave,
  onCreated,
}) {
  const assignedIds = new Set((assigned || []).map((m) => String(m.id)));
  const [selected, setSelected] = useState([]);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creatingBusy, setCreatingBusy] = useState(false);

  const createMaster = async () => {
    if (creatingBusy) return;
    setCreatingBusy(true);
    try {
      const res = await apiFetch(`/api/creator-masters`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), description: newDesc }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(
          e.error || `作成に失敗: [${res.status}] ${res.statusText}`,
        );
      }
      const data = await res.json();
      setCreating(false);
      setNewName("");
      setNewDesc("");
      setSelected((prev) =>
        Array.from(new Set([...prev, String(data.master.id)])),
      );
      onCreated && onCreated();
    } catch (e) {
      console.error(e);
      await showAlertDialog({
        title: "作成エラー",
        message: e.message || "作成に失敗しました",
      });
    } finally {
      setCreatingBusy(false);
    }
  };

  const toggle = (id) => {
    const sid = String(id);
    if (assignedIds.has(sid)) return;
    setSelected((prev) =>
      prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid],
    );
  };

  const handleSave = () => {
    const ids = selected
      .map((x) => Number(x))
      .filter((n) => Number.isFinite(n));
    if (ids.length === 0) {
      onClose();
      return;
    }
    onSave(ids);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[680px] overflow-hidden rounded-2xl border border-[#D2D2D7] bg-white shadow-[0_24px_64px_rgba(15,23,42,0.22)]">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-white/95 px-5 py-4 backdrop-blur supports-[backdrop-filter]:bg-white/85">
          <h3 className="text-[15px] font-semibold text-[#1D1D1F]">
            このJOBを追加するクリエイターマスター
          </h3>
          <button
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#D2D2D7] bg-white text-[#6E6E73] hover:bg-[#F5F5F7]"
            aria-label="閉じる"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[70vh] space-y-3 overflow-y-auto p-5">
          {loading ? (
            <div className="text-sm text-[#6E6E73]">読み込み中...</div>
          ) : error ? (
            <div className="rounded-[10px] border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-sm text-[#B91C1C]">
              {error}
            </div>
          ) : (
            <>
              <div className="text-sm text-[#3C3C43]">
                既に紐付いているマスターはチェック済みで固定表示になります。追加したいマスターにチェックを入れてください。
              </div>
              <ul className="divide-y divide-[#F3F4F6] rounded-xl border border-[#E5E7EB] bg-[#FCFCFD]">
                {(masters || []).map((m) => {
                  const idStr = String(m.id);
                  const already = assignedIds.has(idStr);
                  const checked = already || selected.includes(idStr);
                  return (
                    <li
                      key={m.id}
                      className="flex items-center justify-between px-3 py-2"
                    >
                      <label className="flex items-center gap-3 text-sm text-[#1D1D1F]">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={already}
                          onChange={() => toggle(m.id)}
                        />
                        <span className="truncate max-w-[360px]">{m.name}</span>
                      </label>
                      <span className="text-xs text-[#6E6E73]">
                        {already ? "既に紐付け済み" : ""}
                      </span>
                    </li>
                  );
                })}
                {(masters || []).length === 0 && (
                  <li className="px-3 py-2 text-sm text-[#6E6E73]">
                    まだマスターがありません。下のボタンで作成してください。
                  </li>
                )}
              </ul>

              {!creating ? (
                <button
                  onClick={() => setCreating(true)}
                  className="mt-2 h-9 rounded-[10px] border border-[#D2D2D7] bg-white px-3 text-sm text-[#007AFF] hover:bg-[#F5F9FF]"
                >
                  ＋ 新しいマスターを作成
                </button>
              ) : (
                <div className="mt-2 space-y-2 rounded-xl border border-[#E5E7EB] bg-[#FCFCFD] p-3">
                  <div>
                    <label className="block text-xs text-[#6E6E73]">
                      マスター名
                    </label>
                    <input
                      className="mt-1 h-9 w-full rounded-[10px] border border-[#D2D2D7] bg-white px-2.5 text-sm text-[#1D1D1F] outline-none focus:border-[#93C5FD] focus:ring-2 focus:ring-[#BFDBFE]"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#6E6E73]">
                      説明（任意）
                    </label>
                    <textarea
                      rows={2}
                      className="mt-1 w-full rounded-[10px] border border-[#D2D2D7] bg-white px-2.5 py-2 text-sm text-[#1D1D1F] outline-none focus:border-[#93C5FD] focus:ring-2 focus:ring-[#BFDBFE]"
                      value={newDesc}
                      onChange={(e) => setNewDesc(e.target.value)}
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      onClick={() => setCreating(false)}
                      className="h-9 rounded-[10px] border border-[#D2D2D7] bg-white px-4 text-sm text-[#3C3C43] hover:bg-[#F5F5F7]"
                    >
                      キャンセル
                    </button>
                    <button
                      onClick={createMaster}
                      disabled={creatingBusy || !newName.trim()}
                      className="h-9 rounded-[10px] bg-[#007AFF] px-4 text-sm font-medium text-white hover:bg-[#006BE6] disabled:bg-[#93C5FD] disabled:cursor-not-allowed"
                    >
                      作成
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] bg-[#FCFCFD] px-5 py-4">
          <button
            onClick={onClose}
            className="h-9 rounded-[10px] border border-[#D2D2D7] bg-white px-4 text-sm text-[#3C3C43] hover:bg-[#F5F5F7]"
          >
            閉じる
          </button>
          <button
            onClick={handleSave}
            className="h-9 rounded-[10px] bg-[#007AFF] px-4 text-sm font-medium text-white hover:bg-[#006BE6]"
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
