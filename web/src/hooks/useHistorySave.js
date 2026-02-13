import { useEffect, useRef } from "react";
import apiFetch from "@/utils/apiFetch";

export function useHistorySave(
  hosting,
  results,
  searchType,
  searchValue,
  saveRef,
  historyRefetch,
  creatorsProfiles = [],
  // 追加: ローカル永続化キー（復元時の重複保存を避けるため、保存済みrunIdを書き戻す）
  persistKey,
  // 追加: 保存完了時のコールバック（検索タブでの即時差し替え用）
  onSavedRun,
) {
  const creatorsPatchedRef = useRef(false);
  const savingRef = useRef(false); // POSTの二重送信防止（StrictMode等）

  // 1) 初回保存（投稿結果が揃ったら保存）。この時点でcreatorsが空でもOK
  useEffect(() => {
    const saveIfNeeded = async () => {
      try {
        if (saveRef.current) return; // 既に保存済み
        if (savingRef.current) return; // 送信中
        if (hosting) return; // 画像ホスティング中は待つ
        if (!results || results.length === 0) return; // 結果がない

        savingRef.current = true;
        const res = await apiFetch("/api/history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: searchType,
            query: searchValue,
            results,
            creators: creatorsProfiles, // 空配列でも保存しておく
            createdAt: new Date().toISOString(),
          }),
        });
        if (!res.ok) {
          throw new Error(
            `履歴の保存に失敗しました: [${res.status}] ${res.statusText}`,
          );
        }
        const data = await res.json();
        saveRef.current = data.id; // IDを保持

        // 復元時の重複保存を避けるため、runIdをローカルに書き戻す
        if (typeof window !== "undefined" && persistKey) {
          try {
            const raw = window.localStorage.getItem(persistKey);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed === "object") {
                parsed.runId = data.id;
                window.localStorage.setItem(persistKey, JSON.stringify(parsed));
              }
            }
          } catch (e) {
            console.error("Failed to persist runId:", e);
          }
        }

        // 追加: 呼び出し側に通知（検索タブで即反映のトリガー）
        if (typeof onSavedRun === "function") {
          try {
            onSavedRun(data.id);
          } catch (e) {
            console.error("onSavedRun error:", e);
          }
        }

        historyRefetch && historyRefetch();
      } catch (e) {
        console.error(e);
      } finally {
        savingRef.current = false;
      }
    };
    saveIfNeeded();
  }, [
    hosting,
    results,
    searchType,
    searchValue,
    saveRef,
    historyRefetch,
    creatorsProfiles,
    persistKey,
    onSavedRun,
  ]);

  // 2) クリエイターデータが後から揃ったら、既存レコードをPATCHで更新
  useEffect(() => {
    const patchCreatorsIfNeeded = async () => {
      try {
        const id = saveRef.current;
        if (!id) return; // まだ保存されていない
        if (!creatorsProfiles || creatorsProfiles.length === 0) return; // 追加するデータがない
        if (creatorsPatchedRef.current) return; // 二重実行防止

        const res = await apiFetch(`/api/history/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ creators: creatorsProfiles }),
        });
        if (!res.ok) {
          throw new Error(
            `履歴(クリエイター)の更新に失敗しました: [${res.status}] ${res.statusText}`,
          );
        }
        creatorsPatchedRef.current = true;
        historyRefetch && historyRefetch();
      } catch (e) {
        console.error(e);
      }
    };
    patchCreatorsIfNeeded();
  }, [creatorsProfiles, saveRef, historyRefetch]);
}
