import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";
import { PostCard } from "./PostCard";
import { PostModal } from "@/components/ContentsPage/PostModal";
import {
  usePostNormalization,
  useSelectedPostNormalization,
} from "@/hooks/usePostNormalization";
import { usePostModalNavigation } from "@/hooks/usePostModalNavigation";

/**
 * Shared/read-only version of Latest12Tab.
 * - No mutations (no fetch-profile button)
 * - Keeps the same IG=Latest12 / non-IG=Recent logic as the normal drawer.
 */
export function Latest12TabReadOnly({
  creator,
  mode = "shared",
  publicToken,
}) {
  const workspaceId = getStoredWorkspaceId();

  const [selectedPost, setSelectedPost] = useState(null);

  const isInstagram = creator?.platform === "instagram";
  const recentLimit = 50;
  const token = String(publicToken || "").trim();
  const isShared = mode === "shared" && token;

  // --- Instagram: Latest12 (latest12_posts)
  const {
    data: latest12Data,
    isLoading: latest12Loading,
    error: latest12Error,
  } = useQuery({
    queryKey: [
      "creator-latest12",
      workspaceId || "none",
      creator?.id,
      mode,
      token || "none",
    ],
    enabled: isInstagram && !!creator?.id && !!creator?.hasLatest12,
    queryFn: async () => {
      if (!creator?.id) return { items: [] };
      const endpoint = isShared
        ? `/api/share/lists/${encodeURIComponent(
            token,
          )}/creators/${creator.id}/latest12`
        : `/api/creators/${creator.id}/latest12`;
      const res = await apiFetch(endpoint);
      if (!res.ok) {
        throw new Error(
          `直近投稿（Latest12）の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json();
      if (!json.success) {
        throw new Error(
          json.error?.message || "直近投稿（Latest12）の取得に失敗しました",
        );
      }
      return json.data;
    },
  });

  // --- IG以外: Recent (run_posts) - DB read only
  const {
    data: recentData,
    isLoading: recentLoading,
    error: recentError,
  } = useQuery({
    queryKey: [
      "creator-recent-posts",
      workspaceId || "none",
      creator?.id,
      recentLimit,
      mode,
      token || "none",
    ],
    enabled: !isInstagram && !!creator?.id,
    queryFn: async () => {
      if (!creator?.id) return { items: [] };
      const res = await apiFetch(
        isShared
          ? `/api/share/lists/${encodeURIComponent(
              token,
            )}/creators/${creator.id}/recent-posts?limit=${recentLimit}`
          : `/api/creators/${creator.id}/recent-posts?limit=${recentLimit}`,
      );
      if (!res.ok) {
        throw new Error(
          `直近投稿（Recent）の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json();
      if (!json.success) {
        throw new Error(
          json.error?.message || "直近投稿（Recent）の取得に失敗しました",
        );
      }
      return json.data;
    },
  });

  const latest12Items = latest12Data?.items || [];
  const recentItems = recentData?.items || [];

  const modalItems = isInstagram ? latest12Items : recentItems;
  const normalizedItems = usePostNormalization(modalItems);
  const selectedNormalized = useSelectedPostNormalization(selectedPost);
  const { goPrevModal, goNextModal } = usePostModalNavigation(
    selectedPost,
    setSelectedPost,
    normalizedItems,
  );

  if (isInstagram) {
    if (!creator?.hasLatest12) {
      return <div className="text-sm text-[#6B7280]">未取得</div>;
    }

    if (latest12Loading) {
      return (
        <div className="text-sm text-[#6B7280]">直近投稿を読み込み中...</div>
      );
    }

    if (latest12Error) {
      return (
        <div className="text-sm text-red-600">
          {(latest12Error && latest12Error.message) ||
            "直近投稿（Latest12）の取得に失敗しました"}
        </div>
      );
    }

    if (latest12Items.length === 0) {
      return (
        <div className="text-sm text-[#6B7280]">直近投稿がまだありません。</div>
      );
    }

    return (
      <>
        <div className="grid grid-cols-3 gap-3">
          {latest12Items.map((item) => (
            <PostCard
              key={item.id}
              post={item}
              showEngRate={false}
              showPostDate
              onClick={() => setSelectedPost(item)}
            />
          ))}
        </div>

        <PostModal
          selectedPost={selectedPost}
          selectedNormalized={selectedNormalized}
          isOwnerLike={false}
          actionLoading={false}
          onClose={() => setSelectedPost(null)}
          onPrev={goPrevModal}
          onNext={goNextModal}
          onTombstone={() => {}}
          onMediaDelete={() => {}}
        />
      </>
    );
  }

  // --- IG以外: Recent
  if (recentLoading) {
    return (
      <div className="text-sm text-[#6B7280]">直近投稿を読み込み中...</div>
    );
  }

  if (recentError) {
    return (
      <div className="text-sm text-red-600">
        {(recentError && recentError.message) ||
          "直近投稿（Recent）の取得に失敗しました"}
      </div>
    );
  }

  if (recentItems.length === 0) {
    return <div className="text-sm text-[#6B7280]">未取得</div>;
  }

  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        {recentItems.map((item) => (
          <PostCard
            key={item.id}
            post={item}
            showEngRate={false}
            showPostDate
            onClick={() => setSelectedPost(item)}
          />
        ))}
      </div>

      <PostModal
        selectedPost={selectedPost}
        selectedNormalized={selectedNormalized}
        isOwnerLike={false}
        actionLoading={false}
        onClose={() => setSelectedPost(null)}
        onPrev={goPrevModal}
        onNext={goNextModal}
        onTombstone={() => {}}
        onMediaDelete={() => {}}
      />
    </>
  );
}
