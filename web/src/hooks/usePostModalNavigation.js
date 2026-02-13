import { useMemo, useEffect } from "react";

function pickPostKey(post) {
  if (!post || typeof post !== "object") return null;
  return (
    post.id ??
    post.contentId ??
    post.platformPostId ??
    post.postId ??
    post.postUrl ??
    null
  );
}

export function usePostModalNavigation(
  selectedPost,
  setSelectedPost,
  normalizedItems,
) {
  const selectedIndex = useMemo(() => {
    if (!selectedPost) return -1;
    const key = pickPostKey(selectedPost);
    if (key == null) return -1;

    return normalizedItems.findIndex((x) => {
      const itKey = pickPostKey(x?.it);
      return itKey != null && String(itKey) === String(key);
    });
  }, [normalizedItems, selectedPost]);

  const openByIndex = (idx) => {
    const x = normalizedItems[idx];
    if (!x) return;
    setSelectedPost(x.it);
  };

  const goPrevModal = () => {
    if (selectedIndex < 0) return;
    const nextIdx =
      (selectedIndex - 1 + normalizedItems.length) % normalizedItems.length;
    openByIndex(nextIdx);
  };

  const goNextModal = () => {
    if (selectedIndex < 0) return;
    const nextIdx = (selectedIndex + 1) % normalizedItems.length;
    openByIndex(nextIdx);
  };

  useEffect(() => {
    if (!selectedPost) return;
    const onKey = (e) => {
      if (e.key === "Escape") setSelectedPost(null);
      if (e.key === "ArrowLeft") goPrevModal();
      if (e.key === "ArrowRight") goNextModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPost, selectedIndex, normalizedItems.length]);

  return {
    goPrevModal,
    goNextModal,
  };
}
