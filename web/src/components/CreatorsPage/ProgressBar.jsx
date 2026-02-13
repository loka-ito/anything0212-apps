export function ProgressBar({
  canShowProgress,
  inFlightCount,
  failedCount,
  successCount,
  inFlightPct,
}) {
  if (!canShowProgress) return null;

  return (
    <div className="mb-3 border border-[#E5E7EB] bg-white rounded-md px-3 py-2 text-xs text-[#374151]">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            進捗: <span className="font-semibold">{inFlightCount}</span>件
            取得中
          </span>
          <span>
            失敗: <span className="font-semibold">{failedCount}</span>件
          </span>
          <span>
            完了: <span className="font-semibold">{successCount}</span>件
          </span>
        </div>

        {failedCount > 0 ? (
          <div className="text-[#991B1B]">
            失敗は行の「取得失敗」バッジで確認できます
          </div>
        ) : null}
      </div>

      <div className="mt-2 h-2 bg-[#F3F4F6] rounded overflow-hidden">
        <div
          className="h-2 bg-[#60A5FA]"
          style={{ width: `${inFlightPct}%` }}
        />
      </div>
    </div>
  );
}
