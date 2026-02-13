import { ExternalLink } from "lucide-react";
import {
  isBlockedInstagramCdnUrl,
  platformBadgeLabel,
  formatDateTimeOrDash,
} from "@/utils/creatorProfileFormatters";

export function ProfileHeader({
  creator,
  profileUrl,
  isArchived,
  onRefreshLatest,
  refreshPending = false,
  isSharedMode = false,
}) {
  const displayName = creator?.fullName || creator?.username || "";
  const badge = platformBadgeLabel(creator?.platform);

  const rawProfileImageUrl = creator?.profileImageUrl || null;
  const safeProfileImageUrl = isBlockedInstagramCdnUrl(rawProfileImageUrl)
    ? null
    : rawProfileImageUrl;

  const showRefreshAction =
    typeof onRefreshLatest === "function" && !isSharedMode;

  return (
    <div className="flex items-start gap-3">
      {safeProfileImageUrl ? (
        <img
          src={safeProfileImageUrl}
          alt={creator.username}
          className="w-16 h-16 rounded-full object-cover bg-white ring-1 ring-[#E5E5EA]"
        />
      ) : (
        <div className="w-16 h-16 rounded-full bg-white ring-1 ring-[#E5E5EA]" />
      )}

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <div className="text-[17px] font-semibold tracking-tight text-[#1C1C1E] truncate">
            {displayName}
          </div>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] bg-[#1C1C1E] text-white">
            {badge}
          </span>
          {isArchived ? (
            <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] bg-[#E5E5EA] text-[#3A3A3C]">
              Archived
            </span>
          ) : null}
        </div>

        <div className="mt-0.5">
          {profileUrl ? (
            <a
              href={profileUrl}
              target="_blank"
              rel="noreferrer"
              className="text-sm text-[#007AFF] hover:underline truncate"
            >
              @{creator.username}
            </a>
          ) : (
            <div className="text-sm text-[#6E6E73] truncate">
              @{creator.username}
            </div>
          )}
        </div>

        {creator.externalUrl ? (
          <a
            href={creator.externalUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#007AFF] hover:underline break-all"
          >
            {creator.externalUrl} <ExternalLink className="w-3 h-3" />
          </a>
        ) : null}

        <div className="mt-1 flex items-center justify-between gap-2">
          <div className="text-[11px] text-[#6E6E73]">
            最終取得: {formatDateTimeOrDash(creator.fetchedAt)}
          </div>
          {showRefreshAction ? (
            <button
              type="button"
              onClick={onRefreshLatest}
              disabled={refreshPending}
              className={`h-6 px-2.5 rounded-full text-[11px] border transition-colors ${
                refreshPending
                  ? "bg-[#F2F2F7] border-[#E5E5EA] text-[#8E8E93] cursor-not-allowed"
                  : "bg-white border-[#D1D1D6] text-[#007AFF] hover:bg-[#F5F9FF]"
              }`}
            >
              {refreshPending ? "取得開始中..." : "最新情報の取得"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
