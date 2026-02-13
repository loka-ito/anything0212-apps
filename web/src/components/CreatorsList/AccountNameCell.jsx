import React from "react";
import {
  isBlockedInstagramCdnUrl,
  buildProfileUrl,
} from "@/utils/creatorFormatters";
import { PlatformBadge } from "./PlatformBadge";

export function AccountNameCell({ row, onProfileClick }) {
  const creator = row?._creatorRaw || {};
  const displayName = creator.fullName || creator.username || "";
  const username = creator.username || "";
  const profileUrl = buildProfileUrl(creator.platform, username);

  const candidateProfileImageUrls = [
    creator.profileImageUrl,
    creator.profile_image_hosted_url,
    creator.profile_image_url,
    creator.profilePicUrlHD,
    creator.profilePicUrl,
    creator.iconUrl,
  ];
  const profileImageUrl =
    candidateProfileImageUrls.find(
      (url) => url && !isBlockedInstagramCdnUrl(url),
    ) || null;

  const fetchStatus = String(creator.fetchStatus || "").toLowerCase();
  const shouldShowFetchBadge = !!fetchStatus;

  let fetchBadgeText = null;
  let fetchBadgeClass = null;
  if (fetchStatus === "queued" || fetchStatus === "fetching") {
    fetchBadgeText = "取得中";
    fetchBadgeClass = "bg-[#EFF6FF] text-[#1D4ED8]";
  } else if (fetchStatus === "failed") {
    fetchBadgeText = "取得失敗";
    fetchBadgeClass = "bg-[#FEF2F2] text-[#991B1B]";
  } else if (fetchStatus === "success") {
    fetchBadgeText = "取得完了";
    fetchBadgeClass = "bg-[#ECFDF5] text-[#065F46]";
  }

  return (
    <div
      className="flex items-center gap-3 cursor-pointer"
      onClick={() => onProfileClick(row)}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative w-8 h-8 shrink-0">
          {profileImageUrl ? (
            <img
              src={profileImageUrl}
              alt={username}
              className="w-8 h-8 rounded-full object-cover bg-[#E5E7EB]"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[#E5E7EB]" />
          )}
          <PlatformBadge platform={creator.platform} />
        </div>

        <div className="min-w-0">
          <div className="text-sm font-medium text-[#1D1D1F] truncate">
            {displayName}
          </div>
          <div className="flex items-center gap-2">
            {profileUrl ? (
              <a
                href={profileUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#007AFF] hover:underline truncate"
                onClick={(e) => e.stopPropagation()}
              >
                @{username}
              </a>
            ) : (
              <span className="text-xs text-[#6E6E73] truncate">
                @{username}
              </span>
            )}

            {creator.isArchived ? (
              <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] bg-[#F3F4F6] text-[#6E6E73] border border-[#E5E7EB]">
                Archived
              </span>
            ) : null}

            {shouldShowFetchBadge && fetchBadgeText && fetchBadgeClass ? (
              <span
                className={`inline-flex px-1.5 py-0.5 rounded text-[10px] ${fetchBadgeClass}`}
                title={creator.fetchError || undefined}
              >
                {fetchBadgeText}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
