import React from "react";
import { Instagram, Twitter, Youtube } from "lucide-react";

export function PlatformBadge({ platform }) {
  const p = String(platform || "").toLowerCase();

  let Icon = null;
  let fallbackText = null;
  if (p === "instagram") Icon = Instagram;
  else if (p === "youtube") Icon = Youtube;
  else if (p === "x") Icon = Twitter;
  else if (p === "tiktok") fallbackText = "TT";

  if (!Icon && !fallbackText) return null;

  const iconEl = Icon ? (
    <Icon className="w-3 h-3" />
  ) : (
    <span className="text-[8px] leading-none font-semibold">
      {fallbackText}
    </span>
  );

  return (
    <div
      className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white border border-[#E5E7EB] flex items-center justify-center text-[#111827]"
      title={p || ""}
      aria-label={p || ""}
    >
      {iconEl}
    </div>
  );
}
