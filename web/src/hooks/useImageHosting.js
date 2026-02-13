import { useState, useEffect } from "react";
import apiFetch from "@/utils/apiFetch";

export function useImageHosting(results, setResults) {
  const [hosting, setHosting] = useState(false);
  const [hostError, setHostError] = useState(null);

  useEffect(() => {
    const run = async () => {
      try {
        setHostError(null);
        const toHost = new Set();
        for (const r of results) {
          if (r && r.thumbnailUrl && !r._hostedThumb)
            toHost.add(r.thumbnailUrl);
          if (r && r.profileImageUrl && !r._hostedProfile)
            toHost.add(r.profileImageUrl);
        }
        const urls = Array.from(toHost);
        if (urls.length === 0) return;
        setHosting(true);
        const res = await apiFetch("/api/host-thumbnails", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ urls }),
        });
        if (!res.ok) {
          throw new Error(
            `ホスティングに失敗しました: [${res.status}] ${res.statusText}`,
          );
        }
        const data = await res.json();
        const map = new Map();
        (data.hosted || []).forEach((h) => map.set(h.originalUrl, h.url));
        setResults((prev) =>
          prev.map((r) => {
            const hostedThumb = r.thumbnailUrl && map.get(r.thumbnailUrl);
            const hostedProfile =
              r.profileImageUrl && map.get(r.profileImageUrl);
            if (!hostedThumb && !hostedProfile) return r;
            return {
              ...r,
              thumbnailUrl: hostedThumb || r.thumbnailUrl,
              profileImageUrl: hostedProfile || r.profileImageUrl,
              _hostedThumb: hostedThumb ? true : r._hostedThumb,
              _hostedProfile: hostedProfile ? true : r._hostedProfile,
            };
          }),
        );
        if ((data.failed || []).length > 0) {
          setHostError(
            `一部の画像(${data.failed.length}件)を保存できませんでした。`,
          );
        }
      } catch (e) {
        console.error(e);
        setHostError(e.message || "画像の保存に失敗しました");
      } finally {
        setHosting(false);
      }
    };
    if (results && results.length > 0) {
      run();
    }
  }, [results, setResults]);

  return { hosting, hostError };
}
