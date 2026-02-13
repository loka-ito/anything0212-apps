import apiFetch from "@/utils/apiFetch";
import { showAlertDialog } from "@/utils/showConfirmDialog";

export async function downloadCsv(url, filename) {
  if (typeof window === "undefined") {
    throw new Error("ブラウザ環境でのみCSVダウンロードが可能です");
  }

  try {
    // ✅ Phase2: attach x-workspace-id automatically
    const response = await apiFetch(url, { method: "GET" });

    if (!response.ok) {
      let message = "CSVのダウンロードに失敗しました";

      if (response.status === 401 || response.status === 403) {
        message = "権限がありません。CSVをダウンロードできません。";
      } else if (response.status === 404) {
        message = "対象が見つかりませんでした";
      } else if (response.status >= 500) {
        message = "サーバーエラーによりCSVのダウンロードに失敗しました";
      }

      try {
        const data = await response.json();
        if (data?.error?.message) {
          message = data.error.message;
        }
      } catch (e) {
        // レスポンスがJSONでない場合はそのまま既定メッセージを使う
      }

      throw new Error(message);
    }

    // 上限カット情報があれば取得しておく
    const exportLimit = response.headers.get("X-Export-Limit");
    const exportReturned = response.headers.get("X-Export-Returned");
    const exportTruncated = response.headers.get("X-Export-Truncated");

    const blob = await response.blob();
    const contentType = response.headers.get("content-type") || "";

    // text/csv か、汎用バイナリとして返されている場合のみ許可
    if (
      !contentType.includes("text/csv") &&
      !contentType.includes("application/octet-stream")
    ) {
      // ただし、中身はCSVの可能性もあるので、ここではエラーにせずそのまま進める
      // 開発時に問題があればサーバー側でヘッダーを調整する想定
    }

    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename || "export.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(blobUrl);

    // 上限カットが発生している場合は、簡易通知（任意だが入れておく）
    if (exportTruncated === "1" && exportLimit) {
      const returnedText = exportReturned ? `（${exportReturned}件出力）` : "";
      await showAlertDialog({
        title: "CSV出力上限",
        message:
          `CSVは上限 ${exportLimit}件 まででカットされています${returnedText}。` +
          "必要に応じて条件を絞り込んでください。",
      });
    }
  } catch (error) {
    console.error("downloadCsv error", error);
    throw error;
  }
}
