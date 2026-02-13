import { PlatformIcon } from "./PlatformIcon";

export function AvatarWithPlatformBadge({
  avatarUrl,
  platform,
  alt,
  sizeClass = "h-9 w-9",
  iconClass = "h-4 w-4 text-slate-900",
}) {
  const hasAvatar =
    typeof avatarUrl === "string" && avatarUrl.trim().length > 0;

  return (
    <span className={`relative inline-flex ${sizeClass} overflow-visible`}>
      <span className="inline-flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-slate-100 ring-1 ring-black/5">
        {hasAvatar ? (
          <img
            src={avatarUrl.trim()}
            alt={alt || "avatar"}
            className="h-full w-full object-cover"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <PlatformIcon platform={platform} className={iconClass} />
        )}
      </span>

      {hasAvatar ? (
        <span className="absolute -bottom-1 -right-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-white ring-1 ring-black/10">
          <PlatformIcon
            platform={platform}
            className="h-3 w-3 text-slate-900"
          />
        </span>
      ) : null}
    </span>
  );
}
