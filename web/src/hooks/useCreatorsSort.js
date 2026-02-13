import { useState, useMemo } from "react";

const getComparable = (r, key) => {
  switch (key) {
    case "username":
      return r.username || "";
    case "fullName":
      return r.fullName || "";
    case "nickName":
      return r.nickName || "";
    case "biography":
      return r.biography || "";
    case "externalUrl":
      return r.externalUrl || "";
    case "followersCount":
      return Number(r.followersCount || 0);
    case "followsCount":
      return Number(r.followsCount || 0);
    case "ffRatio":
      return r.ffRatio == null ? null : Number(r.ffRatio);
    case "friendsCount":
      return Number(r.friendsCount || 0);
    case "relatedPostsCount":
      return Number(r.relatedPostsCount || 0);
    case "latestRelatedPostAt": {
      const d = r.latestRelatedPostAt ? new Date(r.latestRelatedPostAt) : null;
      return d && isFinite(d.getTime()) ? d : null;
    }
    case "relatedAvgEng":
      return Number(r.relatedAvgEng || 0);
    case "relatedAvgEngRate":
      return r.relatedAvgEngRate == null ? null : Number(r.relatedAvgEngRate);
    case "relatedAvgLikes":
      return Number(r.relatedAvgLikes || 0);
    case "relatedAvgComments":
      return Number(r.relatedAvgComments || 0);
    case "relatedAvgPlay":
      return Number(r.relatedAvgPlay || 0);
    case "relatedAvgShare":
      return Number(r.relatedAvgShare || 0);
    case "relatedAvgCollect":
      return Number(r.relatedAvgCollect || 0);
    case "latestAvgEng":
      return Number(r.latestAvgEng || 0);
    case "latestAvgEngRate":
      return r.latestAvgEngRate == null ? null : Number(r.latestAvgEngRate);
    case "latestAvgLikes":
      return Number(r.latestAvgLikes || 0);
    case "latestAvgComments":
      return Number(r.latestAvgComments || 0);
    case "videoCount":
      return Number(r.videoCount || 0);
    case "heartCount":
      return Number(r.heartCount || 0);
    case "avgHeart":
      return Number(r.avgHeart || 0);
    case "verified":
      return r.verified ? 1 : 0;
    case "commerceUser":
      return r.commerceUser ? 1 : 0;
    case "ttSeller":
      return r.ttSeller ? 1 : 0;
    default:
      return null;
  }
};

export function useCreatorsSort(rows) {
  const [sort, setSort] = useState({ key: null, dir: "asc" });

  const handleSort = (key) => {
    setSort((prev) => {
      if (prev.key === key) {
        return { key, dir: prev.dir === "asc" ? "desc" : "asc" };
      }
      return { key, dir: "asc" };
    });
  };

  const sortedRows = useMemo(() => {
    const list = [...rows];
    if (!sort.key) return list;
    list.sort((a, b) => {
      const av = getComparable(a, sort.key);
      const bv = getComparable(b, sort.key);
      const dir = sort.dir === "asc" ? 1 : -1;
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (av instanceof Date && bv instanceof Date) {
        return (av.getTime() - bv.getTime()) * dir;
      }
      if (typeof av === "number" && typeof bv === "number") {
        return (av - bv) * dir;
      }
      return String(av).localeCompare(String(bv)) * dir;
    });
    return list;
  }, [rows, sort]);

  return { sortedRows, sort, handleSort };
}
