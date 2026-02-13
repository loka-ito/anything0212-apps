import { HistoryList } from "./HistoryList";
import { HistoryDetail } from "./HistoryDetail";

export function HistoryTab({
  historyData,
  historyLoading,
  historyErr,
  selectedRunId,
  setSelectedRunId,
  selectedRunData,
  runLoading,
  runError,
  historyRefetch,
  onExport,
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <HistoryList
        historyData={historyData}
        historyLoading={historyLoading}
        historyErr={historyErr}
        selectedRunId={selectedRunId}
        setSelectedRunId={setSelectedRunId}
        historyRefetch={historyRefetch}
      />
      <HistoryDetail
        selectedRunId={selectedRunId}
        selectedRunData={selectedRunData}
        runLoading={runLoading}
        runError={runError}
        onExport={onExport}
      />
    </div>
  );
}
