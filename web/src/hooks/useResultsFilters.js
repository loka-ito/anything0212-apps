import { useState, useMemo } from "react";

export function useResultsFilters(results, isTikTok) {
  const [filters, setFilters] = useState({
    username: "",
    caption: "",
    dateFrom: "",
    dateTo: "",
    likesMin: "",
    likesMax: "",
    commentsMin: "",
    commentsMax: "",
    hashtags: "",
    mentions: "",
    tagged: "",
    location: "",
    type: "all",
    format: "all",
    sponsored: "all",
  });

  const clearFilters = () =>
    setFilters({
      username: "",
      caption: "",
      dateFrom: "",
      dateTo: "",
      likesMin: "",
      likesMax: "",
      commentsMin: "",
      commentsMax: "",
      hashtags: "",
      mentions: "",
      tagged: "",
      location: "",
      type: "all",
      format: "all",
      sponsored: "all",
    });

  const filteredResults = useMemo(() => {
    const fromTs = filters.dateFrom
      ? new Date(filters.dateFrom).getTime()
      : null;
    const toTs = filters.dateTo ? new Date(filters.dateTo).getTime() : null;

    const inc = (a, b) =>
      (a || "").toLowerCase().includes((b || "").toLowerCase());
    const num = (v) => Number(v ?? 0) || 0;

    return (results || []).filter((r) => {
      if (filters.username && !inc(r.ownerUsername, filters.username))
        return false;
      if (filters.caption && !inc(r.postCaption, filters.caption)) return false;
      if (filters.hashtags && !inc(r.hashtags, filters.hashtags)) return false;
      if (filters.mentions && !inc(r.mentions, filters.mentions)) return false;
      if (filters.tagged && !inc(r.taggedAccounts, filters.tagged))
        return false;
      if (filters.location && !inc(r.locationName, filters.location))
        return false;

      if (!isTikTok) {
        if (filters.type !== "all" && (r.postType || "-") !== filters.type)
          return false;
        if (
          filters.format !== "all" &&
          (r.postFormat || "-") !== filters.format
        )
          return false;
        if (filters.sponsored !== "all") {
          const is = !!r.isSponsored;
          if (filters.sponsored === "yes" && !is) return false;
          if (filters.sponsored === "no" && is) return false;
        }
      }

      const likes = num(r.likesCount);
      if (filters.likesMin !== "" && likes < Number(filters.likesMin))
        return false;
      if (filters.likesMax !== "" && likes > Number(filters.likesMax))
        return false;
      const comments = num(r.commentsCount);
      if (filters.commentsMin !== "" && comments < Number(filters.commentsMin))
        return false;
      if (filters.commentsMax !== "" && comments > Number(filters.commentsMax))
        return false;

      if (fromTs || toTs) {
        const ts = r.postDate ? new Date(r.postDate).getTime() : null;
        if (fromTs && (!ts || ts < fromTs)) return false;
        if (toTs && (!ts || ts > toTs)) return false;
      }

      return true;
    });
  }, [results, filters, isTikTok]);

  return { filters, setFilters, clearFilters, filteredResults };
}
