/**
 * 検索履歴（search_runs）のステータス定義
 *
 * UI に表示すべきステータスの許可リスト（Allowlist）
 * - blocked は監査ログとして DB に保持するが、ユーザー向け UI には一切表示しない
 * - 新しいステータスを追加する場合は、このリストを更新すること
 *
 * @constant {string[]} HISTORY_VISIBLE_STATUSES
 */
export const HISTORY_VISIBLE_STATUSES = [
  "running", // 実行中
  "queued", // キュー待ち
  "saving", // 保存中
  "saved", // 保存完了
  "saved_with_warnings", // 警告付き保存完了
  "failed", // 失敗
];

/**
 * SQL の WHERE 句で使用する IN リスト用の文字列を生成
 *
 * @returns {string} 例: "('running','queued','saving','saved','saved_with_warnings','failed')"
 */
export function getVisibleStatusesForSQL() {
  return `(${HISTORY_VISIBLE_STATUSES.map((s) => `'${s}'`).join(",")})`;
}

/**
 * 配列形式で取得（sql パラメータバインド用）
 *
 * @returns {string[]}
 */
export function getVisibleStatusesArray() {
  return [...HISTORY_VISIBLE_STATUSES];
}
