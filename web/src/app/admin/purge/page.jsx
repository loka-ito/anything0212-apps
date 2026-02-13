"use client";

import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
import { showConfirmDialog } from "@/utils/showConfirmDialog";
import AdminAppleShell from "@/app/admin/_components/AdminAppleShell";

export default function AdminPurgePage() {
  const [confirmText, setConfirmText] = useState("");
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  // UI-side role is not reliable across envs; rely on requireAdmin() on the server.
  // We use /api/admin/workspaces as a lightweight admin authz check.
  const authzQueryKey = useMemo(() => ["admin-authz-check"], []);

  const authzQuery = useQuery({
    queryKey: authzQueryKey,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", "1");
      params.set("pageSize", "1");
      const url = `/api/admin/workspaces?${params.toString()}`;
      const res = await apiFetch(url);

      if (res.status === 401) return { authStatus: 401 };
      if (res.status === 403) return { authStatus: 403 };

      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        throw new Error(
          `Failed to check admin access: [${res.status}] ${res.statusText}${
            bodyText ? ` ${bodyText}` : ""
          }`,
        );
      }

      return { authStatus: 200 };
    },
  });

  const purgeMutation = useMutation({
    mutationFn: async (what) => {
      const res = await apiFetch("/api/run-data/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ what }),
      });

      if (res.status === 401) {
        throw new Error("ログインが必要です。");
      }
      if (res.status === 403) {
        throw new Error("権限がありません（プロダクト管理者のみ）。");
      }
      if (!res.ok) {
        throw new Error(
          `削除に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      return res.json();
    },
    onSuccess: (data) => {
      setError(null);
      const purged = data?.purged;
      let msg = "削除が完了しました。";
      if (purged === "all") msg = "投稿とクリエイターをすべて削除しました。";
      else if (purged === "posts") msg = "投稿をすべて削除しました。";
      else if (purged === "creators")
        msg = "クリエイターをすべて削除しました。";
      else if (purged === "history") {
        msg =
          "検索履歴をすべて削除しました（関連する投稿・クリエイターも削除されました）。";
      } else if (purged === "reset") {
        msg = "検索履歴＋投稿＋クリエイターをすべて削除しました。";
      }
      setMessage(msg);
    },
    onError: (e) => {
      console.error(e);
      setMessage(null);
      setError(e?.message || "削除中にエラーが発生しました");
    },
  });

  const archiveYoutubeNullMutation = useMutation({
    mutationFn: async () => {
      const res = await apiFetch("/api/creators/archive-youtube-null", {
        method: "POST",
      });

      if (res.status === 401) {
        throw new Error("ログインが必要です。");
      }
      if (res.status === 403) {
        throw new Error("権限がありません（プロダクト管理者のみ）。");
      }
      if (!res.ok) {
        throw new Error(
          `YouTube NULL行のアーカイブに失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      return res.json();
    },
    onSuccess: (data) => {
      setError(null);
      const n = Number(data?.archivedCount || 0);
      const msg =
        n > 0
          ? `YouTube の platform_user_id=NULL の行を ${n}件アーカイブしました。`
          : "YouTube の platform_user_id=NULL の行は見つかりませんでした（または既にアーカイブ済みです）。";
      setMessage(msg);
    },
    onError: (e) => {
      console.error(e);
      setMessage(null);
      setError(e?.message || "アーカイブ中にエラーが発生しました");
    },
  });

  const handlePurge = useCallback(
    async (what) => {
      const needConfirm =
        what === "all" || what === "reset" || what === "history";
      if (needConfirm && confirmText !== "DELETE") {
        setError("実行には確認欄に DELETE と入力してください");
        return;
      }

      const confirmMessage =
        what === "all"
          ? "本当に投稿とクリエイターをすべて削除しますか？この操作は取り消せません。"
          : what === "posts"
            ? "本当に投稿をすべて削除しますか？この操作は取り消せません。"
            : what === "creators"
              ? "本当にクリエイターをすべて削除しますか？この操作は取り消せません。"
              : what === "history"
                ? "本当に検索履歴をすべて削除しますか？（関連する投稿・クリエイターも削除されます）この操作は取り消せません。"
                : "本当に検索履歴＋投稿＋クリエイターをすべて削除しますか？この操作は取り消せません。";

      const ok = await showConfirmDialog({
        title: "削除の確認",
        message: confirmMessage,
        confirmLabel: "実行する",
        danger: true,
      });
      if (!ok) return;

      setError(null);
      setMessage(null);
      purgeMutation.mutate(what);
    },
    [purgeMutation, confirmText],
  );

  const handleArchiveYoutubeNull = useCallback(async () => {
    if (confirmText !== "DELETE") {
      setError("実行には確認欄に DELETE と入力してください");
      return;
    }

    const ok = await showConfirmDialog({
      title: "実行確認",
      message:
        "YouTube の platform_user_id=NULL のクリエイター行をアーカイブします。続行しますか？",
      confirmLabel: "実行する",
      danger: true,
    });
    if (!ok) return;

    setError(null);
    setMessage(null);
    archiveYoutubeNullMutation.mutate();
  }, [archiveYoutubeNullMutation, confirmText]);

  const authStatus = authzQuery.data?.authStatus;

  if (authzQuery.isLoading) {
    return (
      <AdminAppleShell
        title="Purge"
        subtitle="Loading..."
        activePath="/admin/purge"
      >
        <div className="text-sm text-[#6B7280]">Loading...</div>
      </AdminAppleShell>
    );
  }

  if (authStatus === 401) {
    return (
      <AdminAppleShell
        title="Purge"
        subtitle="Login required"
        activePath="/admin/purge"
      >
        <div className="max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_8px_24px_rgba(17,24,39,0.06)]">
          <div className="mb-3 text-base font-semibold text-[#111827]">
            ログインが必要です
          </div>
          <a
            href="/account/signin?callbackUrl=/admin/purge"
            className="inline-flex items-center rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8]"
          >
            Sign in
          </a>
        </div>
      </AdminAppleShell>
    );
  }

  if (authStatus === 403) {
    return (
      <AdminAppleShell
        title="Purge"
        subtitle="Forbidden"
        activePath="/admin/purge"
      >
        <div className="max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_8px_24px_rgba(17,24,39,0.06)]">
          <div className="mb-2 text-base font-semibold text-[#111827]">
            権限がありません
          </div>
          <div className="text-sm text-[#374151]">
            このページはプロダクト管理者のみ利用できます。
          </div>
        </div>
      </AdminAppleShell>
    );
  }

  if (authzQuery.error) {
    const err = authzQuery.error?.message || "Failed to check access";
    return (
      <AdminAppleShell title="Purge" subtitle="Error" activePath="/admin/purge">
        <div className="max-w-md rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] p-5 text-sm text-[#991B1B]">
          {err}
        </div>
      </AdminAppleShell>
    );
  }

  const resetDisabled = purgeMutation.isLoading || confirmText !== "DELETE";
  const historyDisabled = purgeMutation.isLoading || confirmText !== "DELETE";
  const allDisabled = purgeMutation.isLoading || confirmText !== "DELETE";
  const archiveDisabled =
    archiveYoutubeNullMutation.isLoading || confirmText !== "DELETE";

  const resetBtnClass = resetDisabled
    ? "bg-[#9CA3AF]"
    : "bg-[#DC2626] hover:bg-[#B91C1C]";
  const historyBtnClass = historyDisabled
    ? "bg-[#9CA3AF]"
    : "bg-[#EF4444] hover:bg-[#DC2626]";
  const allBtnClass = allDisabled
    ? "bg-[#9CA3AF]"
    : "bg-[#F97316] hover:bg-[#EA580C]";
  const archiveBtnClass = archiveDisabled
    ? "bg-[#9CA3AF]"
    : "bg-[#2563EB] hover:bg-[#1D4ED8]";

  const resetBtnLabel = purgeMutation.isLoading
    ? "処理中..."
    : "履歴を含めて全削除";
  const archiveBtnLabel = archiveYoutubeNullMutation.isLoading
    ? "処理中..."
    : "YouTubeのNULL行をアーカイブ";

  return (
    <AdminAppleShell
      title="Purge"
      subtitle="保存データ削除 / 修復オペレーション（admin専用）"
      activePath="/admin/purge"
    >
      <div className="w-full rounded-3xl border border-[#E5E7EB] bg-white p-4 shadow-[0_12px_30px_rgba(17,24,39,0.06)] sm:p-5">
        <p className="text-sm text-[#374151]">
          下のボタンから保存済みデータを削除できます。
          <br />
          この操作は取り消せません。必要であれば事前にバックアップを行ってください。
        </p>

        <div className="mt-4 rounded-xl border border-[#F97316]/30 bg-[#FFF7ED] p-3 text-sm text-[#7C2D12]">
          注意:
          <ul className="list-disc ml-5 mt-1 space-y-1">
            <li>
              <span className="font-semibold">投稿/クリエイター</span>{" "}
              削除（従来の「全削除」）では
              <span className="font-semibold">search_runs</span>
              （検索履歴）は残ります。
            </li>
            <li>
              <span className="font-semibold">検索履歴の削除</span>{" "}
              を行うと、外部キーにより関連する投稿・クリエイターも同時に削除されます。
            </li>
          </ul>
        </div>

        <div className="mt-6">
          <label className="block text-sm text-[#374151] mb-1">
            確認（"DELETE" と入力）
          </label>
          <input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="DELETE"
            className="w-full rounded-xl border border-[#D1D5DB] px-3 py-2 text-sm outline-none transition focus:border-[#93C5FD] focus:ring-2 focus:ring-[#DBEAFE]"
          />
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            onClick={() => handlePurge("reset")}
            disabled={resetDisabled}
            className={`rounded-xl px-4 py-2 text-sm font-medium text-white ${resetBtnClass}`}
            title="検索履歴＋投稿＋クリエイターをすべて削除"
          >
            {resetBtnLabel}
          </button>

          <button
            onClick={() => handlePurge("history")}
            disabled={historyDisabled}
            className={`rounded-xl px-4 py-2 text-sm font-medium text-white ${historyBtnClass}`}
          >
            検索履歴のみ削除
          </button>

          <button
            onClick={() => handlePurge("all")}
            disabled={allDisabled}
            className={`rounded-xl px-4 py-2 text-sm font-medium text-white ${allBtnClass}`}
          >
            投稿＋クリエイター（履歴は残す）
          </button>
        </div>

        <div className="mt-6 pt-4 border-t border-[#E5E7EB]">
          <div className="text-sm font-semibold text-[#111827]">
            修復（YouTube）
          </div>
          <div className="mt-2 text-sm text-[#374151]">
            YouTube で <span className="font-mono">platform_user_id</span> が
            NULL
            の行が残っていると、同一チャンネルが2行に分裂しやすくなります。まずは
            NULL 行をアーカイブして再発を止めます。
          </div>
          <div className="mt-3">
            <button
              onClick={handleArchiveYoutubeNull}
              disabled={archiveDisabled}
              className={`rounded-xl px-4 py-2 text-sm font-medium text-white ${archiveBtnClass}`}
            >
              {archiveBtnLabel}
            </button>
          </div>
        </div>

        {message ? (
          <div className="mt-4 rounded-xl border border-[#10B981]/30 bg-[#ECFDF3] px-3 py-2 text-sm text-[#065F46]">
            {message}
          </div>
        ) : null}

        {error ? (
          <div className="mt-4 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-sm text-[#991B1B]">
            {error}
          </div>
        ) : null}

        <div className="mt-6 text-xs text-[#6B7280]">
          実行後は「ソースログ」「コンテンツ」「クリエイター」「リスト」ページを再読み込みしてください。
        </div>
      </div>
    </AdminAppleShell>
  );
}
