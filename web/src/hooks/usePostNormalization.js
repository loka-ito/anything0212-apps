import { useMemo } from "react";
import { stripAt } from "@/utils/stringHelpers";
import { formatDateTimeMaybe, pickPostDate } from "@/utils/dateHelpers";

export function usePostNormalization(items) {
  return useMemo(() => {
    return (items || []).map((it) => {
      const img =
        it?.mediaStatus === "deleted"
          ? null
          : it?.thumbnailUrl || it?.displayUrl || null;

      const platform = (it?.platform || it?.sourcePlatform || it?.sns || "")
        ?.toString()
        .toLowerCase();

      const usernameRaw =
        it?.ownerUsername ||
        it?.creatorUsername ||
        it?.username ||
        it?.accountName ||
        it?.ownerFullName ||
        it?.creatorFullName ||
        it?.fullName ||
        it?.displayName ||
        it?.name ||
        "unknown";

      const displayName = stripAt(usernameRaw);

      const captionText = it?.postCaption ? String(it.postCaption) : "";
      const captionDisplay = captionText ? captionText : "\u00A0";

      const likesCount = Number(it?.likesCount || 0);
      const commentsCount = Number(it?.commentsCount || 0);

      const dt = formatDateTimeMaybe(pickPostDate(it));
      const alt = it?.postCaption || usernameRaw || "post";

      const avatarUrl = it?.profileImageUrl || "";

      return {
        it,
        img,
        platform,
        avatarUrl,
        displayName,
        captionDisplay,
        likesCount,
        commentsCount,
        dt,
        alt,
      };
    });
  }, [items]);
}

export function useSelectedPostNormalization(selectedPost) {
  return useMemo(() => {
    if (!selectedPost) return null;

    const platform = (
      selectedPost?.platform ||
      selectedPost?.sourcePlatform ||
      selectedPost?.sns ||
      ""
    )
      ?.toString()
      .toLowerCase();

    const usernameRaw =
      selectedPost?.ownerUsername ||
      selectedPost?.creatorUsername ||
      selectedPost?.username ||
      selectedPost?.accountName ||
      selectedPost?.ownerFullName ||
      selectedPost?.creatorFullName ||
      selectedPost?.fullName ||
      selectedPost?.displayName ||
      selectedPost?.name ||
      "unknown";

    const displayName = stripAt(usernameRaw);

    const dt = formatDateTimeMaybe(pickPostDate(selectedPost));
    const likesCount = Number(selectedPost?.likesCount || 0);
    const commentsCount = Number(selectedPost?.commentsCount || 0);

    const img =
      selectedPost?.mediaStatus === "deleted"
        ? null
        : selectedPost?.thumbnailUrl || selectedPost?.displayUrl || null;

    const caption = selectedPost?.postCaption
      ? String(selectedPost.postCaption)
      : "";

    const avatarUrl = selectedPost?.profileImageUrl || "";

    return {
      platform,
      displayName,
      dt,
      likesCount,
      commentsCount,
      img,
      caption,
      avatarUrl,
    };
  }, [selectedPost]);
}
