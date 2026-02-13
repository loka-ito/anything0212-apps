import { useMemo, useState } from "react";
import { Download, RefreshCcw, AlertTriangle } from "lucide-react";
import apiFetch from "@/utils/apiFetch";
import { showAlertDialog } from "@/utils/showConfirmDialog";

function statusBadge(statusRaw) {
  const s = String(statusRaw || "").toLowerCase();
  if (s === "failed") {
    return {
      label: "FAILED",
      cls: "bg-red-50 text-red-700 border border-red-200",
    };
  }
  if (s === "saved_with_warnings") {
    return {
      label: "WARN",
      cls: "bg-amber-50 text-amber-800 border border-amber-200",
    };
  }
  if (s === "saving") {
    return {
      label: "SAVING",
      cls: "bg-[#F3F4F6] text-[#374151] border border-[#E5E7EB]",
    };
  }
  if (s === "running") {
    return {
      label: "RUNNING",
      cls: "bg-[#F3F4F6] text-[#374151] border border-[#E5E7EB]",
    };
  }
  if (s === "saved") {
    return {
      label: "SAVED",
      cls: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    };
  }
  return {
    label: s ? s.toUpperCase() : "UNKNOWN",
    cls: "bg-[#F3F4F6] text-[#374151] border border-[#E5E7EB]",
  };
}

export function HistoryDetailHeader({
  selectedRunData,
  selectedRunId,
  subTab,
  filteredPostsLength,
  creatorsLength,
  onExportPosts,
  onExportCreators,
}) {
  const [repairing, setRepairing] = useState(false);

  const run = selectedRunData?.run || null;
  const runStatus = run?.status || null;
  const runErrorMessage = run?.error_message || null;

  const badge = useMemo(() => statusBadge(runStatus), [runStatus]);
  const canRepair =
    !!selectedRunId &&
    (String(runStatus || "").toLowerCase() === "failed" ||
      String(runStatus || "").toLowerCase() === "saved_with_warnings");

  const createdAtLabel = useMemo(() => {
    if (!run?.created_at) return null;
    try {
      return new Date(run.created_at).toLocaleString("ja-JP");
    } catch {
      return null;
    }
  }, [run?.created_at]);

  const errorMessageLabel = runErrorMessage ? String(runErrorMessage) : null;

  const handleRepair = async () => {
    if (!selectedRunId) return;

    setRepairing(true);
    try {
      const res = await apiFetch(`/api/history/${selectedRunId}/repair`, {
        method: "POST",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `repairに失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      if (typeof window !== "undefined") {
        window.location.reload();
      }
    } catch (e) {
      console.error(e);
      await showAlertDialog({
        title: "repairエラー",
        message: e?.message || "repairに失敗しました",
      });
    } finally {
      setRepairing(false);
    }
  };

  return (
    <div className="p-4 border-b border-[#E5E7EB] flex items-center justify-between gap-3 flex-wrap">
      <div className="flex items-center gap-3 min-w-0">
        <h2 className="text-lg font-semibold text-[#111827]">保存された結果</h2>
        {createdAtLabel ? (
          <span className="text-sm text-[#6B7280]">{createdAtLabel}</span>
        ) : null}
        {runStatus ? (
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${badge.cls}`}
            title={runStatus}
          >
            {badge.label}
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        {canRepair ? (
          <button
            onClick={handleRepair}
            disabled={repairing}
            className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg border border-[#E5E7EB] text-[#374151] bg-white hover:bg-[#F9FAFB] disabled:opacity-60"
            title="search_runs の results/creators から再正規化します"
          >
            <RefreshCcw className="w-4 h-4" />
            repair
          </button>
        ) : null}

        {subTab === "posts" && filteredPostsLength > 0 && (
          <button
            onClick={onExportPosts}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#2563EB] hover:bg-[#EFF6FF] rounded-lg transition-colors"
          >
            <Download className="w-4 h-4" strokeWidth={2} />
            CSVエクスポート
          </button>
        )}

        {subTab === "creators" && creatorsLength > 0 && (
          <button
            onClick={onExportCreators}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#2563EB] hover:bg-[#EFF6FF] rounded-lg transition-colors"
          >
            <Download className="w-4 h-4" strokeWidth={2} />
            CSVエクスポート
          </button>
        )}
      </div>

      {errorMessageLabel && canRepair ? (
        <div className="w-full mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-[1px]" />
          <div className="min-w-0 break-words">{errorMessageLabel}</div>
        </div>
      ) : null}
    </div>
  );
}
