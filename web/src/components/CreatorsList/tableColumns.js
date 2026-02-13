// apps/web/src/components/CreatorsList/tableColumns.js

export const columns = [
  { key: "accountName", label: "クリエイター" },
  { key: "biography", label: "プロフィール" },
  { key: "followers", label: "フォロワー" },
  { key: "following", label: "フォロー" },
  { key: "ffRatio", label: "FF比" },

  // 直近（Latest）を先に
  { key: "latestThumbs", label: "直近投稿" },
  { key: "latestAvgLikes", label: "平均いいね（直近）" },
  { key: "latestAvgComments", label: "平均コメント（直近）" },
  { key: "latestAvgEng", label: "平均ENG（直近）" },
  { key: "latestEngRate", label: "ENG率（直近）" },
  { key: "latestAvgViews", label: "平均再生（直近）" },

  // 関連（Related）を後に
  { key: "relatedThumbs", label: "関連投稿" },
  { key: "relatedPostCount", label: "関連投稿数" },
  { key: "relatedAvgLikes", label: "平均いいね（関連）" },
  { key: "relatedAvgComments", label: "平均コメント（関連）" },
  { key: "relatedAvgEng", label: "平均ENG（関連）" },
  { key: "relatedEngRate", label: "ENG率（関連）" },
  { key: "relatedAvgViews", label: "平均再生（関連）" },
];

export const numericColumns = [
  "followers",
  "following",
  "ffRatio",

  // 直近（Latest）
  "latestAvgLikes",
  "latestAvgComments",
  "latestAvgEng",
  "latestEngRate",
  "latestAvgViews",

  // 関連（Related）
  "relatedPostCount",
  "relatedAvgLikes",
  "relatedAvgComments",
  "relatedAvgEng",
  "relatedEngRate",
  "relatedAvgViews",
];
