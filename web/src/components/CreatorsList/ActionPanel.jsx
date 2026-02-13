import React from "react";

export function ActionPanel({
  selectedCount,
  onClearSelection,
  onShowDmSender,
  onShowLabelModal,
  onShowProjectModal,
  onShowDeleteModal,
}) {
  return (
    <div className="bg-blue-50/90 backdrop-blur-sm border-b border-blue-100 py-2 px-4 flex items-center gap-4 sticky top-0 z-10 w-full rounded-lg shadow-sm mb-4">
      <div className="flex items-center gap-2">
        <button
          onClick={onClearSelection}
          className="text-gray-600 hover:text-gray-800 p-1"
        >
          <i className="fas fa-times"></i>
        </button>
        <span className="text-sm text-gray-700 font-medium">
          {selectedCount}個選択中
        </span>
      </div>
      <div className="h-4 border-r border-gray-300"></div>
      <div className="flex items-center gap-2">
        <button
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-blue-100 transition-colors duration-200"
          onClick={onShowDmSender}
          title="メッセージ送信"
        >
          <i className="far fa-comment text-gray-600"></i>
        </button>
        <button
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-blue-100 transition-colors duration-200"
          onClick={onShowLabelModal}
          title="ユーザーラベル"
        >
          <i className="far fa-tags text-gray-600"></i>
        </button>
        <button
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-blue-100 transition-colors duration-200"
          onClick={onShowProjectModal}
          title="プロジェクト"
        >
          <i className="far fa-flag text-gray-600"></i>
        </button>
        <button
          className="w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center hover:bg-blue-100 transition-colors duration-200"
          title="CSVダウンロード"
        >
          <i className="far fa-download text-gray-600"></i>
        </button>
        <button
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-blue-100 transition-colors duration-200"
          onClick={onShowDeleteModal}
          title="削除"
        >
          <i className="far fa-trash text-gray-600"></i>
        </button>
        <button
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-blue-100 transition-colors duration-200"
          title="その他"
        >
          <i className="fas fa-ellipsis-h text-gray-600"></i>
        </button>
      </div>
    </div>
  );
}
