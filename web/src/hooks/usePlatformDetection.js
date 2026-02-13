import { useMemo } from "react";

export function usePlatformDetection(platform, results) {
  return useMemo(() => {
    if (platform === "tiktok") return true;

    const first = results && results[0];
    if (!first) return false;
    if (String(first.postUrl || "").includes("tiktok.com")) return true;
    if (
      typeof first.playCount === "number" ||
      typeof first.collectCount === "number"
    )
      return true;
    if (first.sourcePlatform === "tiktok") return true;
    return false;
  }, [platform, results]);
}
