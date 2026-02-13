import { useState, useEffect } from "react";
import { safeNumber } from "@/utils/creatorFormatters";

export function useTableData(items, thumbsMap, statsMap) {
  const [tableData, setTableData] = useState([]);

  useEffect(() => {
    const list = Array.isArray(items) ? items : [];

    const mapped = list.map((creator) => {
      const c = creator && typeof creator === "object" ? creator : {};
      const thumbKey = String(c.id);
      const statRow = statsMap?.[thumbKey] || {};
      const relatedStats = statRow.related || {};
      const recentStats = statRow.recent || {};
      const latest12Stats = statRow.latest12 || {};

      const platform = String(c.platform || "").toLowerCase();
      const isInstagram = platform === "instagram";

      // Spec:
      // - Instagram "直近投稿" = latest12
      // - Non-IG "直近投稿" = recent（manual_register 最新run）
      // - "関連投稿" = related（source由来のみ / manual_register除外）
      const latestStats = isInstagram ? latest12Stats : recentStats;

      return {
        id: c.id,
        _creatorRaw: c,

        accountName: c.fullName || c.username || "",
        biography: c.bio || "",

        followers: safeNumber(c.followersCount),
        following: safeNumber(c.followsCount),
        ffRatio: null, // Will be formatted in display

        relatedThumbs: thumbsMap?.[thumbKey]?.related || null,
        relatedPostCount: safeNumber(relatedStats.postCount) ?? 0,
        relatedAvgLikes: safeNumber(relatedStats.avgLikes),
        relatedAvgComments: safeNumber(relatedStats.avgComments),
        relatedAvgEng: safeNumber(relatedStats.avgEng),
        relatedEngRate: safeNumber(relatedStats.engRate),
        relatedAvgViews: safeNumber(relatedStats.avgViews),

        latestThumbs: isInstagram
          ? thumbsMap?.[thumbKey]?.latest12 || null
          : thumbsMap?.[thumbKey]?.recent || null,
        latestAvgLikes: safeNumber(latestStats.avgLikes),
        latestAvgComments: safeNumber(latestStats.avgComments),
        latestAvgEng: safeNumber(latestStats.avgEng),
        latestEngRate: safeNumber(latestStats.engRate),
        latestAvgViews: safeNumber(latestStats.avgViews),
      };
    });

    setTableData(mapped);
  }, [items, thumbsMap, statsMap]);

  return tableData;
}
