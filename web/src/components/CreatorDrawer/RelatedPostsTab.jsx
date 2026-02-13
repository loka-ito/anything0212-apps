import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import apiFetch, { getStoredWorkspaceId } from "@/utils/apiFetch";
import { PostCard } from "./PostCard";
import { PostModal } from "@/components/ContentsPage/PostModal";
import {
  usePostNormalization,
  useSelectedPostNormalization,
} from "@/hooks/usePostNormalization";
import { usePostModalNavigation } from "@/hooks/usePostModalNavigation";

export function RelatedPostsTab({ creator, mode = "default", publicToken }) {
  const workspaceId = getStoredWorkspaceId();

  const [selectedPost, setSelectedPost] = useState(null);

  const {
    data: relatedData,
    isLoading: relatedLoading,
    error: relatedError,
  } = useQuery({
    queryKey: [
      "creator-related-contents",
      workspaceId || "none",
      creator?.id,
      mode,
      String(publicToken || "").trim() || "none",
    ],
    enabled: !!creator?.id,
    refetchOnMount: "always", // ✅ backendレスポンス形が変わっても必ず取り直す
    queryFn: async () => {
      if (!creator?.id) return { groups: [] };
      const token = String(publicToken || "").trim();
      const isShared = mode === "shared" && token;
      const basePath = isShared
        ? `/api/share/lists/${encodeURIComponent(
            token,
          )}/creators/${creator.id}/related-contents`
        : `/api/creators/${creator.id}/related-contents`;
      const res = await apiFetch(
        basePath,
      );
      if (!res.ok) {
        throw new Error(
          `関連投稿の取得に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }
      const json = await res.json();
      if (!json.success) {
        throw new Error(json.error?.message || "関連投稿の取得に失敗しました");
      }
      return json.data;
    },
  });

  const relatedGroups = relatedData?.groups || [];

  // ✅ フロント側でも最終防衛として (platform, postId) で一意化する
  // - group は executedAt DESC を想定（APIが最新runを代表として返す）
  // - 上から順に見て初出だけ描画することで「最新runの値」を優先できる
  const seen = new Set();
  const dedupedGroups = relatedGroups
    .map((g) => {
      const items = Array.isArray(g.items) ? g.items : [];
      const filtered = [];
      for (const it of items) {
        const platform = it?.platform ? String(it.platform) : "";
        const postId = it?.postId ? String(it.postId) : "";
        const key = platform && postId ? `${platform}:${postId}` : null;

        if (!key) {
          // platform/postId が無いデータは従来どおり表示（ただし key は contentId で安定させる）
          filtered.push(it);
          continue;
        }

        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        filtered.push(it);
      }

      return {
        ...g,
        items: filtered,
        contentCount: filtered.length,
      };
    })
    .filter((g) => (Array.isArray(g.items) ? g.items.length : 0) > 0);

  const modalItems = useMemo(() => {
    return dedupedGroups.flatMap((g) =>
      Array.isArray(g.items) ? g.items : [],
    );
  }, [dedupedGroups]);

  const normalizedItems = usePostNormalization(modalItems);
  const selectedNormalized = useSelectedPostNormalization(selectedPost);
  const { goPrevModal, goNextModal } = usePostModalNavigation(
    selectedPost,
    setSelectedPost,
    normalizedItems,
  );

  if (relatedLoading) {
    return (
      <div className="text-sm text-[#6B7280]">関連投稿を読み込み中...</div>
    );
  }

  if (relatedError) {
    return (
      <div className="text-sm text-red-600">
        {(relatedError && relatedError.message) ||
          "関連投稿の取得に失敗しました"}
      </div>
    );
  }

  if (dedupedGroups.length === 0) {
    return (
      <div className="text-sm text-[#6B7280]">関連投稿がまだありません。</div>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-4">
        {dedupedGroups.map((group) => {
          const executedAtLabel = group.executedAt
            ? new Date(group.executedAt).toLocaleString("ja-JP")
            : "";
          const count =
            typeof group.contentCount === "number"
              ? group.contentCount
              : group.items?.length || 0;

          // Spec: "すべて見る" は creator_id + source_id 固定フィルタで表示
          const sourceUrl =
            group.sourceId && creator?.id
              ? `/sources/${group.sourceId}?creatorId=${creator.id}`
              : group.sourceId
                ? `/sources/${group.sourceId}`
                : null;

          return (
            <section
              key={group.sourceId}
              className="border-t border-[#E5E5EA] pt-3"
            >
              <div className="flex items-center justify-between mb-2 gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#111827] truncate">
                    {group.sourceName}
                  </div>
                  <div className="text-[11px] text-[#6B7280] truncate">
                    {executedAtLabel && `実行日: ${executedAtLabel} `}
                    {`(${count}件)`}
                  </div>
                </div>
                {sourceUrl ? (
                  <a
                    href={sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-[#4B5563] hover:text-[#111827] hover:underline whitespace-nowrap"
                  >
                    すべて見る
                  </a>
                ) : null}
              </div>
              <div className="grid grid-cols-3 gap-3">
                {group.items.map((item) => {
                  const platform = item?.platform ? String(item.platform) : "";
                  const postId = item?.postId ? String(item.postId) : "";
                  const key =
                    platform && postId
                      ? `${platform}:${postId}`
                      : item.contentId;
                  return (
                    <PostCard
                      key={key}
                      post={item}
                      showEngRate
                      onClick={() => setSelectedPost(item)}
                    />
                  );
                })}
              </div>
            </section>
          );
        })}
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
