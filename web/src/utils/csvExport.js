export function exportToCSV(data, nameSuffix = "current") {
  const arr = Array.isArray(data) ? data : [];
  if (arr.length === 0) return;

  const headers = [
    "投稿ID",
    "投稿タイプ",
    "投稿URL",
    "投稿本文",
    "投稿日時",
    "ハッシュタグ",
    "メンションしたアカウント",
    "いいね数",
    "コメント数",
    "投稿フォーマット",
    "広告・タイアップ投稿か",
    "タグ付けしたアカウント",
    "位置情報名",
    "投稿者名",
    "投稿者ユーザー名",
    // 仕様に合わせ: 投稿者ID → ユーザーID
    "ユーザーID",
  ];
  const rows = arr.map((r) => [
    r.postId || "",
    r.postType || "",
    r.postUrl || r.url || "",
    `"${(r.postCaption || r.title || "").replace(/"/g, '""')}"`,
    r.postDate || r.date || "",
    `"${(r.hashtagsString || r.hashtags || "").toString().replace(/"/g, '""')}"`,
    `"${(r.mentions || "").toString().replace(/"/g, '""')}"`,
    r.likesCount || r.likes || 0,
    r.commentsCount || 0,
    r.postFormat || "",
    r.isSponsored ? "はい" : "いいえ",
    `"${(r.taggedAccounts || "").replace(/"/g, '""')}"`,
    `"${(r.locationName || "").replace(/"/g, '""')}"`,
    `"${(r.ownerFullName || "").replace(/"/g, '""')}"`,
    r.ownerUsername || "",
    r.ownerId || r.authorId || r.channelId || "",
  ]);

  const csvContent = [
    headers.join(","),
    ...rows.map((row) => row.join(",")),
  ].join("\n");

  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `influencers_posts_${nameSuffix}_${new Date().getTime()}.csv`;
  link.click();
}

export function exportTikTokCreatorsCSV(
  rows = [],
  nameSuffix = "tiktok_creators",
) {
  const arr = Array.isArray(rows) ? rows : [];
  if (arr.length === 0) return;

  const headers = [
    "ユーザーID",
    "ユーザー名",
    "ユーザーネーム",
    "バイオ",
    "外部リンクURL",
    "コマースユーザー",
    "TikTok Shop出品者",
    "認証バッジ",
    "フォロワー数",
    "フォロー数",
    "FF比率（%）",
    "相互フォロー人数",
    "関連動画数",
    "平均再生回数",
    "平均いいね数",
    "平均コメント数",
    "共有回数（平均）",
    "保存数（平均）",
    "公開動画数",
    "累計いいね獲得数",
    "平均いいね数",
    "プロフィールURL",
    "アイコンURL",
  ];

  const rowsOut = arr.map((r) => {
    const followers = Number(r.followersCount || 0);
    const follows = Number(r.followsCount || 0);
    const ffPercent =
      followers > 0 ? ((follows / followers) * 100).toFixed(2) : "";
    return [
      r.authorId || "",
      `@${r.username || ""}`,
      r.nickName || r.fullName || "",
      `"${(r.biography || "").replace(/"/g, '""')}"`,
      r.bioLink || r.externalUrl || "",
      r.commerceUser ? "はい" : "いいえ",
      r.ttSeller ? "はい" : "いいえ",
      r.verified ? "はい" : "いいえ",
      Number(r.followersCount || 0),
      Number(r.followsCount || 0),
      ffPercent,
      Number(r.friendsCount || 0),
      Number(r.relatedPostsCount || 0),
      Number(r.relatedAvgPlay || 0).toFixed(2),
      Number(r.relatedAvgLikes || 0).toFixed(2),
      Number(r.relatedAvgComments || 0).toFixed(2),
      Number(r.relatedAvgShare || 0).toFixed(2),
      Number(r.relatedAvgCollect || 0).toFixed(2),
      Number(r.videoCount || 0),
      Number(r.heartCount || 0),
      Number(r.avgHeart || 0).toFixed(2),
      r.profileUrl ||
        (r.username ? `https://www.tiktok.com/@${r.username}` : ""),
      r.iconUrl || "",
    ];
  });

  const csvContent = [
    headers.join(","),
    ...rowsOut.map((row) => row.join(",")),
  ].join("\n");
  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${nameSuffix}_${new Date().getTime()}.csv`;
  link.click();
}

export function exportYouTubeCreatorsCSV(
  rows = [],
  nameSuffix = "youtube_creators",
) {
  const arr = Array.isArray(rows) ? rows : [];
  if (arr.length === 0) return;

  const headers = [
    "プロフィール画像URL",
    "クリエイター名",
    "ハンドル名",
    "チャンネルID",
    "登録者数",
    "関連動画数",
    "最新の関連動画投稿日",
    "平均再生回数",
    "平均高評価数",
    "平均コメント数",
    "ハッシュタグ一覧（関連動画）",
    "検索キーワード",
    "チャンネルURL",
  ];

  const rowsOut = arr.map((r) => [
    r.iconUrl || "",
    r.fullName || r.username || "",
    `@${r.username || ""}`,
    r.channelId || "",
    Number(r.followersCount || 0),
    Number(r.relatedPostsCount || 0),
    r.latestRelatedPostAt || "",
    Number(r.relatedAvgPlay || 0).toFixed(2),
    Number(r.relatedAvgLikes || 0).toFixed(2),
    Number(r.relatedAvgComments || 0).toFixed(2),
    `"${(r.relatedHashtagsText || "").replace(/"/g, '""')}"`,
    r.input || "",
    r.externalUrl || "",
  ]);

  const csvContent = [
    headers.join(","),
    ...rowsOut.map((row) => row.join(",")),
  ].join("\n");
  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${nameSuffix}_${new Date().getTime()}.csv`;
  link.click();
}

export function exportXCreatorsCSV(rows = [], nameSuffix = "x_creators") {
  const arr = Array.isArray(rows) ? rows : [];
  if (arr.length === 0) return;

  const headers = [
    "プロフィール画像URL",
    "クリエイター名（表示名）",
    "ハンドル名",
    "ユーザーID",
    "フォロワー数",
    "フォロー数",
    "FF比率",
    "関連ポスト数",
    "最新の関連ポスト日時",
    "平均いいね数",
    "平均リポスト数",
    "平均返信数",
    "平均インプレッション数",
    "ハッシュタグ一覧（関連ポスト）",
    "検索キーワード",
    "プロフィールURL",
  ];

  const rowsOut = arr.map((r) => {
    const follows = Number(r.followsCount || 0);
    const followers = Number(r.followersCount || 0);
    const ff = follows > 0 ? (followers / follows).toFixed(2) : "";
    return [
      r.iconUrl || "",
      r.fullName || r.username || "",
      `@${r.username || ""}`,
      r.authorId || "",
      followers,
      follows,
      ff,
      Number(r.relatedPostsCount || 0),
      r.latestRelatedPostAt || "",
      Number(r.relatedAvgLikes || 0).toFixed(2),
      Number(r.relatedAvgShare || 0).toFixed(2),
      Number(r.relatedAvgComments || 0).toFixed(2),
      Number(r.relatedAvgPlay || 0).toFixed(2),
      `"${(r.relatedHashtagsText || "").replace(/"/g, '""')}"`,
      r.input || "",
      r.profileUrl || (r.username ? `https://x.com/${r.username}` : ""),
    ];
  });

  const csvContent = [
    headers.join(","),
    ...rowsOut.map((row) => row.join(",")),
  ].join("\n");
  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${nameSuffix}_${new Date().getTime()}.csv`;
  link.click();
}
