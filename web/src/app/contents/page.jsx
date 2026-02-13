"use client";

import { useEffect, useState } from "react";
import useUser from "@/utils/useUser";
import { isOwnerUserId } from "@/utils/ownerAllowlist";
import { HeaderBar } from "@/components/HeaderBar";
import { PostGrid } from "@/components/ContentsPage/PostGrid";
import { Pagination } from "@/components/ContentsPage/Pagination";
import { PostModal } from "@/components/ContentsPage/PostModal";
import { FilterControls } from "@/components/ContentsPage/FilterControls";
import { useContentsData } from "@/hooks/useContentsData";
import { useRunStatus } from "@/hooks/useRunStatus";
import {
  usePostNormalization,
  useSelectedPostNormalization,
} from "@/hooks/usePostNormalization";
import { usePostActions } from "@/hooks/usePostActions";
import { usePostModalNavigation } from "@/hooks/usePostModalNavigation";
import { usePendingRunId } from "@/hooks/usePendingRunId";

export default function ContentsGridPage() {
  const { data: currentUser } = useUser();

  const [selectedPost, setSelectedPost] = useState(null);
  const [pendingError, setPendingError] = useState(null);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [platformFilter, setPlatformFilter] = useState("all");
  const [runFilter, setRunFilter] = useState("all");
  const [sortBy, setSortBy] = useState("date_desc");

  const { pendingRunId } = usePendingRunId();

  const { data: runStatusData } = useRunStatus(pendingRunId);

  const {
    data: postsData,
    isLoading: postsLoading,
    error: postsError,
    refetch,
  } = useContentsData({
    page,
    pageSize,
    runId: runFilter,
    platform: platformFilter,
    sort: sortBy,
  });

  // ✅ reset to page 1 whenever filters change (run / platform / sort)
  useEffect(() => {
    setPage(1);
  }, [runFilter, platformFilter, sortBy]);

  useEffect(() => {
    if (!pendingRunId) return;

    const status = runStatusData?.status;
    const saved = !!runStatusData?.saved;
    const errMsg = runStatusData?.historyError || runStatusData?.errorMessage;

    if (status === "failed") {
      setPendingError(errMsg || "保存に失敗しました");
      return;
    }
    if (saved || status === "saved") {
      setPendingError(null);
      setPage(1);
      refetch();
    }
  }, [pendingRunId, runStatusData, refetch]);

  const items = postsData?.items || [];
  const total = Number(postsData?.total || 0);
  const totalPages =
    pageSize > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 1;

  const canGoPrev = page > 1;
  const canGoNext = page < totalPages;
  const countText = `${total}件中 ${items.length}件を表示（${page}/${totalPages}ページ）`;

  const isOwnerLike = currentUser?.id ? isOwnerUserId(currentUser.id) : false;

  const normalizedItems = usePostNormalization(items);
  const selectedNormalized = useSelectedPostNormalization(selectedPost);

  const { actionError, actionLoading, handleTombstone, handleMediaDelete } =
    usePostActions(refetch);

  const { goPrevModal, goNextModal } = usePostModalNavigation(
    selectedPost,
    setSelectedPost,
    normalizedItems,
  );

  return (
    <>
      <HeaderBar className="bg-[#F5F5F7] z-[70]" paddingClassName="px-0">
        <FilterControls
          title="コンテンツ"
          count={total}
          platformFilter={platformFilter}
          setPlatformFilter={setPlatformFilter}
          runFilter={runFilter}
          setRunFilter={setRunFilter}
          sortBy={sortBy}
          setSortBy={setSortBy}
          pageSize={pageSize}
          setPageSize={setPageSize}
          setPage={setPage}
        />
      </HeaderBar>

      <div className="w-full max-w-none h-[calc(100vh-var(--header-height))] min-h-0 flex flex-col overflow-hidden bg-[#F5F5F7] relative">
        <div className="flex-1 min-h-0 overflow-auto bg-[#F5F5F7]">
          <div className="px-4 sm:px-6 lg:px-10 py-6 pb-6">
            {pendingError ? (
              <div className="mb-3 text-sm text-red-600">{pendingError}</div>
            ) : null}
            {actionError ? (
              <div className="mb-3 text-sm text-red-600">{actionError}</div>
            ) : null}

            {postsLoading ? (
              <div className="text-sm text-[#6B7280]">投稿を読み込み中...</div>
            ) : postsError ? (
              <div className="text-sm text-red-600">
                {(postsError && postsError.message) ||
                  "投稿の取得に失敗しました"}
              </div>
            ) : normalizedItems.length === 0 ? (
              <div className="text-sm text-[#6B7280]">投稿がありません。</div>
            ) : (
              <>
                <PostGrid
                  items={normalizedItems}
                  onPostClick={setSelectedPost}
                />

                <Pagination
                  page={page}
                  totalPages={totalPages}
                  canGoPrev={canGoPrev}
                  canGoNext={canGoNext}
                  summaryText={countText}
                  onPrev={() => canGoPrev && setPage((p) => Math.max(1, p - 1))}
                  onNext={() =>
                    canGoNext && setPage((p) => Math.min(totalPages, p + 1))
                  }
                />
              </>
            )}
          </div>
        </div>
      </div>

      <PostModal
        selectedPost={selectedPost}
        selectedNormalized={selectedNormalized}
        isOwnerLike={isOwnerLike}
        actionLoading={actionLoading}
        onClose={() => setSelectedPost(null)}
        onPrev={goPrevModal}
        onNext={goNextModal}
        onTombstone={() => handleTombstone(selectedPost, setSelectedPost)}
        onMediaDelete={() => handleMediaDelete(selectedPost, setSelectedPost)}
      />
    </>
  );
}
