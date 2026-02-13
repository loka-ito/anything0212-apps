function platformMeta(platform) {
  const p = String(platform || "instagram").toLowerCase();

  if (p === "youtube") {
    return {
      title: "+ クリエイター追加",
      subtitle:
        "1行に1件。handle / URL どちらでもOK。空行・重複は自動で除去します。",
      label: "YouTube（handle / URL）",
      placeholder:
        "例:\n@MrBeast\nhttps://www.youtube.com/@MrBeast\nhttps://www.youtube.com/channel/UCxxxx",
      note: "※ channelId の直接入力は不要です。handle / URL から取得します（内部で確定します）。",
      submitText: "登録して取得（動画5件）",
    };
  }

  if (p === "x") {
    return {
      title: "+ クリエイター追加",
      subtitle: "1行に1件。@あり/なしOK。空行・重複は自動で除去します。",
      label: "X username",
      placeholder: "例:\n@elonmusk\nopenai",
      note: "※ @は自動で外します。小文字化して登録します。",
      submitText: "登録して取得（投稿5件）",
    };
  }

  if (p === "tiktok") {
    return {
      title: "+ クリエイター追加",
      subtitle: "1行に1件。@あり/なしOK。空行・重複は自動で除去します。",
      label: "TikTok username",
      placeholder: "例:\n@charlidamelio\ncreator_name",
      note: "※ @は自動で外します。小文字化して登録します。",
      submitText: "登録して取得（投稿5件）",
    };
  }

  // instagram (existing behavior)
  return {
    title: "+ クリエイター追加",
    subtitle: "1行に1件。@あり/なしOK。空行・重複は自動で除去します。",
    label: "Instagram username",
    placeholder: "例:\n@somecreator\nanother_user",
    note: "（参考）Instagramは既存仕様のまま動きます。",
    submitText: "追加（取得開始）",
  };
}

export function AddCreatorModal({
  open,
  onClose,
  manualPlatform,
  onChangeManualPlatform,
  manualUsernamesText,
  onChangeManualUsernamesText,
  parsedManualUsernames,
  manualError,
  accepted,
  onSubmit,
  isPending,
}) {
  if (!open) return null;

  const meta = platformMeta(manualPlatform);
  const parsedCount = Array.isArray(parsedManualUsernames)
    ? parsedManualUsernames.length
    : 0;

  return (
    <div
      className="fixed inset-0 z-[100010] flex items-center justify-center px-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="absolute inset-0 bg-black/35 backdrop-blur-[1px]"
        onClick={() => {
          if (isPending) return;
          onClose();
        }}
      />

      <div className="relative w-full max-w-[640px] rounded-2xl border border-[#D2D2D7] bg-white shadow-[0_24px_64px_rgba(15,23,42,0.22)] overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] bg-white/95 px-5 py-4 backdrop-blur supports-[backdrop-filter]:bg-white/85">
          <div className="min-w-0">
            <div className="text-[15px] font-semibold text-[#1D1D1F]">
              {meta.title}
            </div>
            <div className="mt-1 text-xs text-[#6E6E73]">{meta.subtitle}</div>
          </div>

          <div className="w-[188px]">
            <label className="mb-1 block text-xs text-[#6E6E73]">
              Platform
            </label>
            <select
              value={manualPlatform}
              onChange={(e) => onChangeManualPlatform(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-[#D2D2D7] bg-white px-2.5 text-sm text-[#1D1D1F] outline-none focus:border-[#93C5FD] focus:ring-2 focus:ring-[#BFDBFE]"
              disabled={isPending}
            >
              <option value="instagram">Instagram</option>
              <option value="youtube">YouTube</option>
              <option value="x">X</option>
              <option value="tiktok">TikTok</option>
            </select>
          </div>
        </div>

        <div className="p-5">
          <label className="mb-1.5 block text-xs text-[#6E6E73]">
            {meta.label}
          </label>
          <textarea
            rows={6}
            value={manualUsernamesText}
            onChange={(e) => onChangeManualUsernamesText(e.target.value)}
            placeholder={meta.placeholder}
            className="w-full rounded-[10px] border border-[#D2D2D7] bg-white px-3 py-2 text-sm text-[#1D1D1F] outline-none focus:border-[#93C5FD] focus:ring-2 focus:ring-[#BFDBFE]"
            disabled={isPending}
          />

          <div className="mt-2 flex flex-col gap-1 text-xs text-[#6E6E73] sm:flex-row sm:items-center sm:justify-between">
            <div>{parsedCount} items</div>
            <div>{meta.note}</div>
          </div>

          {manualError ? (
            <div className="mt-3 rounded-[10px] border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-sm text-[#B91C1C]">
              {manualError}
            </div>
          ) : null}

          {/* ✅ 決定仕様: 受付メッセージのみ表示（成功/失敗の結果表は出さない） */}
          {accepted ? (
            <div className="mt-3 rounded-[10px] border border-[#BFDBFE] bg-[#EFF6FF] p-3">
              <div className="text-sm text-[#1D4ED8]">
                登録を受け付けました。データ取得が完了すると、クリエイター一覧に表示されます。
              </div>
            </div>
          ) : null}
        </div>

        {/* ✅ 結果テーブルは表示しない（manualResultsはUIに出さない） */}

        <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] bg-[#FCFCFD] px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-[10px] border border-[#D2D2D7] bg-white px-4 text-sm text-[#3C3C43] hover:bg-[#F5F5F7] disabled:opacity-50"
            disabled={isPending}
          >
            閉じる
          </button>
          <button
            type="button"
            onClick={onSubmit}
            className="h-9 rounded-[10px] bg-[#007AFF] px-4 text-sm font-medium text-white hover:bg-[#006BE6] disabled:bg-[#93C5FD] disabled:cursor-not-allowed"
            disabled={isPending}
          >
            {isPending ? "送信中..." : meta.submitText}
          </button>
        </div>
      </div>
    </div>
  );
}
