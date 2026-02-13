import { useCallback, useEffect, useMemo, useState } from "react";
import { CreatorsListTable } from "@/components/CreatorsList/CreatorsListTable";
import { useCreatorsStats } from "@/hooks/useCreatorsStats";
import { useCreatorsThumbnails } from "@/hooks/useCreatorsThumbnails";
import { SubTabNavigation } from "./HistoryDetail/SubTabNavigation";
import { PostsTable } from "./HistoryDetail/PostsTable";
import useServerRunPosts from "@/hooks/useServerRunPosts";
import { Pagination } from "@/components/CreatorsPage/Pagination";
import { exportToCSV } from "@/utils/csvExport";

function firstText(...values) {
  for (const value of values) {
    const s = String(value || "").trim();
    if (s) return s;
  }
  return "";
}

function firstNumber(...values) {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function normalizeHandle(value) {
  return String(value || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
}

function toNumericCreatorId(...values) {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return Math.trunc(n);
  }
  return null;
}

function pickProfileImageUrl(creator) {
  return firstText(
    creator?.profile_image_hosted_url,
    creator?.profileImageUrl,
    creator?.profile_image_url,
    creator?.profilePicUrlHD,
    creator?.profilePicUrl,
    creator?.iconUrl,
  );
}

function toCsvCell(value) {
  if (value == null) return "";
  let text = "";
  if (Array.isArray(value)) {
    text = value.join(" / ");
  } else if (typeof value === "object") {
    try {
      text = JSON.stringify(value);
    } catch {
      text = String(value);
    }
  } else {
    text = String(value);
  }
  const normalized = text.replace(/\r?\n/g, " ");
  if (/[",\n]/.test(normalized)) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }
  return normalized;
}

function downloadCsvFile(fileName, headers, rows) {
  if (typeof document === "undefined") return;
  const csv = [
    headers.map(toCsvCell).join(","),
    ...rows.map((row) => row.map(toCsvCell).join(",")),
  ].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function buildCreatorItems(creators, fallbackPlatform) {
  const list = Array.isArray(creators) ? creators : [];
  const items = [];
  const numericIds = [];
  const seen = new Set();

  list.forEach((creator, index) => {
    const username = firstText(
      creator?.username,
      creator?.userName,
      creator?.ownerUsername,
      creator?.channelUsername,
      creator?.handle,
    ).replace(/^@/, "");

    const fullName = firstText(
      creator?.fullName,
      creator?.full_name,
      creator?.channelName,
      creator?.ownerFullName,
      creator?.nickName,
      username,
    );

    const creatorId = toNumericCreatorId(
      creator?.creatorId,
      creator?.creator_id,
      creator?.id,
    );

    const fallbackId = `user:${normalizeHandle(username) || index}`;
    const itemId = creatorId || fallbackId;

    if (seen.has(String(itemId))) return;
    seen.add(String(itemId));

    if (creatorId) numericIds.push(creatorId);

    items.push({
      id: itemId,
      platform: firstText(
        creator?.platform,
        fallbackPlatform,
        "instagram",
      ).toLowerCase(),
      username,
      fullName,
      bio: firstText(creator?.bio, creator?.biography, creator?.description),
      profileImageUrl: pickProfileImageUrl(creator) || null,
      followersCount: firstNumber(
        creator?.followersCount,
        creator?.followers_count,
        creator?.numberOfSubscribers,
      ),
      followsCount: firstNumber(
        creator?.followsCount,
        creator?.follows_count,
        creator?.followingCount,
      ),
      hasLatest12: Boolean(creator?.hasLatest12),
    });
  });

  return {
    items,
    numericIds: Array.from(new Set(numericIds)),
  };
}

export function HistoryDetail({
  selectedRunId,
  selectedRunData,
  runLoading,
  runError,
}) {
  const [subTab, setSubTab] = useState("posts");

  const run = selectedRunData?.run || null;
  const searchType = String(run?.search_type || "").toLowerCase();
  const isManualRegister = searchType === "manual_register";

  const posts = run?.results || [];
  const creators = run?.creators || [];
  const searchQuery = String(selectedRunData?.run?.search_query || "");

  // 推定プラットフォーム（最初の投稿のsourcePlatformで判定）
  const inferredPlatform =
    (Array.isArray(posts) && posts[0]?.sourcePlatform) || "instagram";

  // Server-side pagination & filters (when a run is selected)
  const server = useServerRunPosts(selectedRunId);

  // Decide whether to use server-backed posts or fallback to local JSON posts saved in search_runs
  const hasLocalPosts = Array.isArray(posts) && posts.length > 0;

  // ✅ UX: ローカル(results)がある場合はそれを優先し、勝手に server mode に切り替えて
  // 並び順や表示内容（例: TikTokのメンション一覧）が変わらないようにする。
  // ローカルが無い場合は server mode を使う。
  const isServerMode =
    !!selectedRunId &&
    !hasLocalPosts &&
    (server.total > 0 || server.isFetching);

  const effectivePosts = isServerMode ? server.items : posts;
  const emptySelectedIds = useMemo(() => new Set(), []);
  const activeSubTab = isManualRegister ? "creators" : subTab;

  useEffect(() => {
    if (!selectedRunId) return;
    setSubTab(isManualRegister ? "creators" : "posts");
  }, [selectedRunId, isManualRegister]);

  const creatorModel = useMemo(
    () => buildCreatorItems(creators, inferredPlatform),
    [creators, inferredPlatform],
  );

  // creators/stats API の上限(200)に合わせる
  const creatorIdsForStats = useMemo(
    () => creatorModel.numericIds.slice(0, 200),
    [creatorModel.numericIds],
  );

  const {
    data: thumbnailsData,
    isLoading: isThumbnailsLoading,
    error: thumbnailsError,
  } = useCreatorsThumbnails({ ids: creatorIdsForStats });
  const {
    data: statsData,
    isLoading: isStatsLoading,
    error: statsError,
  } = useCreatorsStats({ ids: creatorIdsForStats });

  const thumbsByCreatorId = thumbnailsData?.items || {};
  const statsByCreatorId = statsData?.items || {};

  const creatorItems = useMemo(() => {
    return (creatorModel.items || []).map((item) => {
      if (String(item.platform || "").toLowerCase() !== "instagram") {
        return item;
      }
      const key = String(item.id);
      const latest12Count = Number(
        statsByCreatorId?.[key]?.latest12?.postCount || 0,
      );
      if (latest12Count > 0) {
        return { ...item, hasLatest12: true };
      }
      return item;
    });
  }, [creatorModel.items, statsByCreatorId]);

  const creatorCsvRows = useMemo(() => {
    return (creatorItems || []).map((item) => {
      const stat = statsByCreatorId?.[String(item.id)] || {};
      const related = stat?.related || {};
      const recent = stat?.recent || {};
      const latest12 = stat?.latest12 || {};
      const isInstagram =
        String(item?.platform || "").toLowerCase() === "instagram";
      const latest = isInstagram ? latest12 : recent;

      return {
        platform: item?.platform || "",
        username: item?.username || "",
        fullName: item?.fullName || "",
        bio: item?.bio || "",
        followersCount: item?.followersCount ?? "",
        followsCount: item?.followsCount ?? "",
        relatedPostCount: related?.postCount ?? "",
        relatedAvgLikes: related?.avgLikes ?? "",
        relatedAvgComments: related?.avgComments ?? "",
        relatedAvgEng: related?.avgEng ?? "",
        relatedEngRate: related?.engRate ?? "",
        relatedAvgViews: related?.avgViews ?? "",
        relatedLatestPostedAt: related?.latestPostedAt ?? "",
        latestPostCount: latest?.postCount ?? "",
        latestAvgLikes: latest?.avgLikes ?? "",
        latestAvgComments: latest?.avgComments ?? "",
        latestAvgEng: latest?.avgEng ?? "",
        latestEngRate: latest?.engRate ?? "",
        latestAvgViews: latest?.avgViews ?? "",
        latestPostedAt: latest?.latestPostedAt ?? "",
      };
    });
  }, [creatorItems, statsByCreatorId]);

  const canExportCsv = useMemo(() => {
    if (activeSubTab === "posts") {
      return (
        !runLoading &&
        Array.isArray(effectivePosts) &&
        effectivePosts.length > 0
      );
    }
    return (
      !runLoading &&
      !isStatsLoading &&
      Array.isArray(creatorCsvRows) &&
      creatorCsvRows.length > 0
    );
  }, [
    activeSubTab,
    creatorCsvRows,
    effectivePosts,
    isStatsLoading,
    runLoading,
  ]);

  const handleExportCsv = useCallback(() => {
    const runIdPart = String(selectedRunId || "run");
    if (activeSubTab === "posts") {
      exportToCSV(effectivePosts, `source_log_${runIdPart}_posts`);
      return;
    }

    const headers = [
      "platform",
      "username",
      "full_name",
      "bio",
      "followers_count",
      "follows_count",
      "related_post_count",
      "related_avg_likes",
      "related_avg_comments",
      "related_avg_eng",
      "related_eng_rate",
      "related_avg_views",
      "related_latest_posted_at",
      "latest_post_count",
      "latest_avg_likes",
      "latest_avg_comments",
      "latest_avg_eng",
      "latest_eng_rate",
      "latest_avg_views",
      "latest_posted_at",
    ];
    const rows = creatorCsvRows.map((r) => [
      r.platform,
      r.username,
      r.fullName,
      r.bio,
      r.followersCount,
      r.followsCount,
      r.relatedPostCount,
      r.relatedAvgLikes,
      r.relatedAvgComments,
      r.relatedAvgEng,
      r.relatedEngRate,
      r.relatedAvgViews,
      r.relatedLatestPostedAt,
      r.latestPostCount,
      r.latestAvgLikes,
      r.latestAvgComments,
      r.latestAvgEng,
      r.latestEngRate,
      r.latestAvgViews,
      r.latestPostedAt,
    ]);
    downloadCsvFile(`source_log_${runIdPart}_creators.csv`, headers, rows);
  }, [activeSubTab, creatorCsvRows, effectivePosts, selectedRunId]);

  const postFooter = useMemo(() => {
    if (isServerMode) {
      const total = Number(server.total || 0);
      const showingFrom =
        total > 0 ? (server.page - 1) * server.pageSize + 1 : 0;
      const showingTo =
        total > 0 ? Math.min(server.page * server.pageSize, total) : 0;
      const totalPages = Math.max(Number(server.pageCount || 1), 1);

      return (
        <Pagination
          totalCount={total}
          showingFrom={showingFrom}
          showingTo={showingTo}
          effectivePage={server.page}
          totalPages={totalPages}
          onPrevPage={() => server.setPage((p) => Math.max(1, p - 1))}
          onNextPage={() => server.setPage((p) => Math.min(totalPages, p + 1))}
          className="text-sm text-[#6B7280]"
        />
      );
    }

    const total = Array.isArray(effectivePosts) ? effectivePosts.length : 0;
    return (
      <Pagination
        totalCount={total}
        showingFrom={total > 0 ? 1 : 0}
        showingTo={total}
        effectivePage={1}
        totalPages={1}
        onPrevPage={() => {}}
        onNextPage={() => {}}
        className="text-sm text-[#6B7280]"
      />
    );
  }, [
    effectivePosts,
    isServerMode,
    server.page,
    server.pageCount,
    server.pageSize,
    server.setPage,
    server.total,
  ]);

  return (
    <div className="h-full min-h-0 flex flex-col md:col-span-2">
      {!isManualRegister ? (
        <SubTabNavigation
          subTab={subTab}
          setSubTab={setSubTab}
          onExportCsv={handleExportCsv}
          exportDisabled={!canExportCsv}
        />
      ) : (
        <SubTabNavigation
          subTab={activeSubTab}
          setSubTab={() => {}}
          onExportCsv={handleExportCsv}
          exportDisabled={!canExportCsv}
          hideTabs
        />
      )}

      {!selectedRunId ? (
        <div className="p-6 text-sm text-[#6B7280]">
          左の一覧から履歴を選択してください
        </div>
      ) : runLoading ? (
        <div className="p-6 text-sm text-[#6B7280]">読み込み中...</div>
      ) : runError ? (
        <div className="p-6 text-sm text-red-700">
          {runError.message || "履歴の読み込みに失敗しました"}
        </div>
      ) : activeSubTab === "creators" ? (
        <div className="flex-1 min-h-0">
          <CreatorsListTable
            items={creatorItems}
            onRowClick={() => {}}
            thumbnailsByCreatorId={thumbsByCreatorId}
            isThumbnailsLoading={isThumbnailsLoading}
            thumbnailsError={thumbnailsError}
            statsByCreatorId={statsByCreatorId}
            isStatsLoading={isStatsLoading}
            statsError={statsError}
            selectedIds={emptySelectedIds}
            onToggleSelect={() => {}}
            onToggleSelectAll={() => {}}
            highlightedCreatorId={null}
            isLoading={isThumbnailsLoading || isStatsLoading}
            error={thumbnailsError || statsError || null}
            totalCount={creatorItems.length}
            showingFrom={creatorItems.length > 0 ? 1 : 0}
            showingTo={creatorItems.length}
            effectivePage={1}
            totalPages={1}
            onPrevPage={() => {}}
            onNextPage={() => {}}
            showSelection={false}
            surfaceClassName="h-full min-h-0 flex flex-col rounded-xl border border-[#E5E7EB] bg-white shadow-sm overflow-hidden"
          />
        </div>
      ) : (
        <PostsTable
          posts={effectivePosts}
          creators={creators}
          searchQuery={searchQuery}
          footer={postFooter}
        />
      )}
    </div>
  );
}
