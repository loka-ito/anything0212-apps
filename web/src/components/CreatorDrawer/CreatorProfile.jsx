import { useEffect, useRef, useMemo, useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";
import { showAlertDialog } from "@/utils/showConfirmDialog";
import { useCreatorLists } from "@/hooks/useCreatorLists";
import { useCreatorStats } from "@/hooks/useCreatorStats";
import { useCreatorLabels } from "@/hooks/useCreatorLabels";
import { useCreatorNote } from "@/hooks/useCreatorNote";
import { useCreatorArchiveToggle } from "@/hooks/useCreatorArchiveToggle";
import { buildProfileUrl } from "@/utils/creatorProfileFormatters";
import { ProfileHeader } from "./ProfileHeader";
import { BasicStats } from "./BasicStats";
import { RecentStats } from "./RecentStats";
import { RelatedStats } from "./RelatedStats";
import { Latest12Stats } from "./Latest12Stats";
import { ListStatusSection } from "./ListStatusSection";
import { LabelsSection } from "./LabelsSection";
import { NoteSection } from "./NoteSection";
import { ArchiveConfirmModal } from "./ArchiveConfirmModal";
import ListJudgementCard from "./ListJudgementCard";

function getCreatorIdFromAny(creator) {
  if (!creator) return null;
  const v = creator?.id ?? creator?.creatorId ?? creator?.creator_id ?? null;
  return v != null ? String(v) : null;
}

function buildManualRefreshInput(creator) {
  const platform = String(creator?.platform || "")
    .trim()
    .toLowerCase();

  const username = String(creator?.username || "").trim();
  const externalUrl = String(creator?.externalUrl || "").trim();

  if (!platform) {
    return {
      ok: false,
      error: "プラットフォーム情報が不足しています。",
    };
  }

  if (!["instagram", "tiktok", "youtube", "x"].includes(platform)) {
    return {
      ok: false,
      error: `未対応のプラットフォームです: ${platform}`,
    };
  }

  const input = username || externalUrl;
  if (!input) {
    return {
      ok: false,
      error: "再取得に必要なユーザー名が見つかりません。",
    };
  }

  return {
    ok: true,
    platform,
    input,
  };
}

function CreatorProfileShared({
  creator,
  // shared: anyone can edit judgement (via share API) => canEditJudgement should be true
  enableJudgementControls = false,
  currentJudgement,
  canEditJudgement,
  onChangeJudgement,
  publicToken,
}) {
  const creatorId = useMemo(() => getCreatorIdFromAny(creator), [creator]);

  const {
    statsLoading,
    statsError,
    relatedStats,
    recentStats,
    latest12Stats,
    relatedPostCount,
    recentPostCount,
    latest12Count,
  } = useCreatorStats(creatorId);

  const platform = String(creator?.platform || "").toLowerCase();
  const isInstagram = platform === "instagram";
  const isYouTube = platform === "youtube";

  const profileUrl = buildProfileUrl(creator?.platform, creator?.username);

  const canShowArchiveCounts = !statsLoading && !statsError;
  const latestHas =
    !statsLoading && Array.isArray(latest12Stats) && latest12Stats.length > 0;

  if (!creator) return null;

  return (
    <div className="p-5 border-b md:border-b-0 md:border-r border-[#E5E5EA] flex flex-col gap-4">
      <ProfileHeader
        creator={creator}
        profileUrl={profileUrl}
        isArchived={Boolean(creator?.isArchived)}
        isSharedMode
      />

      {/* Bio */}
      <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4">
        <div className="text-xs font-semibold text-[#6E6E73] mb-1">Bio</div>
        <div className="text-sm text-[#1C1C1E] whitespace-pre-wrap break-words">
          {creator.bio || "—"}
        </div>
      </div>

      {/* ✅ shared: judgement card (between ProfileHeader and BasicStats) */}
      {enableJudgementControls ? (
        <ListJudgementCard
          mode="shared"
          publicToken={publicToken}
          creatorId={creatorId}
          judgementStatus={currentJudgement}
          judgementNote={creator?.judgementNote}
          canEdit={canEditJudgement}
          onChangeJudgement={onChangeJudgement}
        />
      ) : null}

      <BasicStats creator={creator} />

      {!isInstagram ? (
        <RecentStats
          statsLoading={statsLoading}
          recentPostCount={recentPostCount}
          recentStats={recentStats}
          isYouTube={isYouTube}
          isSharedMode
        />
      ) : null}

      <RelatedStats
        statsLoading={statsLoading}
        statsError={statsError}
        relatedPostCount={relatedPostCount}
        relatedStats={relatedStats}
      />

      {isInstagram ? (
        <Latest12Stats
          creator={creator}
          statsLoading={statsLoading}
          canShowArchiveCounts={canShowArchiveCounts}
          latest12Count={latest12Count}
          latest12Stats={latest12Stats}
          isSharedMode
        />
      ) : null}

      {/* shared: no admin area */}
      <ArchiveConfirmModal
        isArchived={Boolean(creator?.isArchived)}
        showArchiveConfirm={false}
        setShowArchiveConfirm={() => {}}
        archiveMutation={null}
        canShowArchiveCounts={canShowArchiveCounts}
        relatedPostCount={relatedPostCount}
        latest12Count={latest12Count}
        latestHas={latestHas}
        isInstagram={isInstagram}
      />
    </div>
  );
}

function CreatorProfileFull({
  creator,
  isOwnerLike,
  hideListStatusSection = false,
  contextListId,
  enableJudgementControls = false,
  currentJudgement,
  canEditJudgement,
  onChangeJudgement,
}) {
  const queryClient = useQueryClient();
  const creatorId = useMemo(() => getCreatorIdFromAny(creator), [creator]);

  const {
    creatorLists,
    availableLists,
    isLoading: listsLoading,
    error: listsError,
    handleAddToList,
    handleRemoveFromList,
    handleUpdateStatus,
  } = useCreatorLists(creatorId, isOwnerLike);

  const {
    statsLoading,
    statsError,
    relatedStats,
    recentStats,
    latest12Stats,
    relatedPostCount,
    recentPostCount,
    latest12Count,
  } = useCreatorStats(creatorId);

  const {
    labelsSorted,
    labelInput,
    setLabelInput,
    addLabel,
    addLabelsMutation,
    removeLabelsMutation,
    resetLabels,
  } = useCreatorLabels(creatorId, creator?.labels);

  const { localNote, noteDirty, noteMutation, resetNote, updateNote } =
    useCreatorNote(creatorId, isOwnerLike);

  const {
    isArchived,
    showArchiveConfirm,
    setShowArchiveConfirm,
    archiveMutation,
    resetArchiveState,
  } = useCreatorArchiveToggle(creatorId);

  // ✅ reset only when creatorId changes
  const lastResetCreatorIdRef = useRef(null);

  // ✅ Keep track of what server note we've last synced into local state.
  // This prevents "save -> refetch old value -> local rollback" issues.
  const lastSyncedNoteRef = useRef("");

  useEffect(() => {
    if (!creatorId) return;
    if (lastResetCreatorIdRef.current === creatorId) return;

    lastResetCreatorIdRef.current = creatorId;

    resetLabels(creator?.labels);

    // Initial sync for note when switching creator
    const initialServerNote = creator?.note ?? "";
    resetNote(initialServerNote);
    lastSyncedNoteRef.current = initialServerNote;

    resetArchiveState(creator?.isArchived);
  }, [
    creatorId,
    resetLabels,
    resetNote,
    resetArchiveState,
    creator?.labels,
    creator?.note,
    creator?.isArchived,
  ]);

  // ✅ Sync server-updated creator.note into local state ONLY when:
  // - user isn't editing (noteDirty=false)
  // - mutation isn't pending
  // - server value differs from the last synced server value
  useEffect(() => {
    if (!creatorId) return;

    // Don't override while user is typing
    if (noteDirty) return;

    // Don't override while saving
    if (noteMutation?.isPending) return;

    const serverNote = creator?.note ?? "";
    const lastSynced = lastSyncedNoteRef.current ?? "";

    // If nothing changed on the server compared to what we already synced, do nothing
    if (serverNote === lastSynced) return;

    // Server note truly changed => sync
    resetNote(serverNote);
    lastSyncedNoteRef.current = serverNote;
  }, [creatorId, creator?.note, noteDirty, noteMutation?.isPending, resetNote]);

  const platform = String(creator?.platform || "").toLowerCase();
  const isInstagram = platform === "instagram";
  const isYouTube = platform === "youtube";

  const profileUrl = buildProfileUrl(creator?.platform, creator?.username);

  const canShowArchiveCounts = !statsLoading && !statsError;
  const latestHas =
    !statsLoading && Array.isArray(latest12Stats) && latest12Stats.length > 0;

  const refreshLatestMutation = useMutation({
    mutationFn: async () => {
      const payload = buildManualRefreshInput(creator);
      if (!payload.ok) {
        throw new Error(payload.error || "再取得パラメータが不正です。");
      }

      const res = await apiFetch("/api/creators/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: payload.platform,
          inputs: [payload.input],
          acceptOnly: true,
        }),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            `最新情報の取得開始に失敗しました: [${res.status}] ${res.statusText}`,
        );
      }

      return json;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["creators"],
          exact: false,
        }),
        queryClient.invalidateQueries({
          queryKey: ["creator-stats-single"],
          exact: false,
        }),
        queryClient.invalidateQueries({
          queryKey: ["creator-latest12"],
          exact: false,
        }),
        queryClient.invalidateQueries({
          queryKey: ["creator-recent-posts"],
          exact: false,
        }),
        queryClient.invalidateQueries({
          queryKey: ["creator-related-contents"],
          exact: false,
        }),
        queryClient.invalidateQueries({
          queryKey: ["creator-related-profiles"],
          exact: false,
        }),
      ]);

      void showAlertDialog({
        title: "最新情報の取得を開始しました",
        message:
          "再取得を受け付けました。完了まで数分かかる場合があります。しばらくしてから更新してください。",
      });
    },
    onError: (e) => {
      console.error(e);
      void showAlertDialog({
        title: "最新情報の取得エラー",
        message: e?.message || "最新情報の取得開始に失敗しました。",
      });
    },
  });

  const refreshPending = refreshLatestMutation.isPending;
  const handleRefreshLatest = useCallback(() => {
    if (refreshPending) return;
    refreshLatestMutation.mutate();
  }, [refreshPending, refreshLatestMutation]);

  if (!creator) return null;

  return (
    <div className="p-5 border-b md:border-b-0 md:border-r border-[#E5E5EA] flex flex-col gap-4">
      <ProfileHeader
        creator={creator}
        profileUrl={profileUrl}
        isArchived={isArchived}
        onRefreshLatest={handleRefreshLatest}
        refreshPending={refreshPending}
      />

      {/* Bio */}
      <div className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4">
        <div className="text-xs font-semibold text-[#6E6E73] mb-1">Bio</div>
        <div className="text-sm text-[#1C1C1E] whitespace-pre-wrap break-words">
          {creator.bio || "—"}
        </div>
      </div>

      {/* ✅ list-only: judgement card (between ProfileHeader and BasicStats) */}
      {enableJudgementControls && contextListId ? (
        <ListJudgementCard
          mode="default"
          listId={contextListId}
          creatorId={creatorId}
          judgementStatus={currentJudgement}
          judgementNote={creator?.judgementNote}
          canEdit={canEditJudgement}
          onChangeJudgement={onChangeJudgement}
        />
      ) : null}

      <BasicStats creator={creator} />

      {!isInstagram ? (
        <RecentStats
          statsLoading={statsLoading}
          recentPostCount={recentPostCount}
          recentStats={recentStats}
          isYouTube={isYouTube}
          onRefreshLatest={handleRefreshLatest}
          refreshPending={refreshPending}
        />
      ) : null}

      <RelatedStats
        statsLoading={statsLoading}
        statsError={statsError}
        relatedPostCount={relatedPostCount}
        relatedStats={relatedStats}
      />

      {isInstagram ? (
        <Latest12Stats
          creator={creator}
          statsLoading={statsLoading}
          canShowArchiveCounts={canShowArchiveCounts}
          latest12Count={latest12Count}
          latest12Stats={latest12Stats}
          onRefreshLatest={handleRefreshLatest}
          refreshPending={refreshPending}
        />
      ) : null}

      {/* 管理 */}
      <div className="pt-4 border-t border-[#E5E5EA] flex flex-col gap-3">
        <div className="text-xs font-semibold text-[#6E6E73]">管理</div>

        {!hideListStatusSection ? (
          <ListStatusSection
            creatorLists={creatorLists}
            availableLists={availableLists}
            listsLoading={listsLoading}
            listsError={listsError}
            isOwnerLike={isOwnerLike}
            handleUpdateStatus={handleUpdateStatus}
            handleRemoveFromList={handleRemoveFromList}
            handleAddToList={handleAddToList}
          />
        ) : null}

        <LabelsSection
          labelsSorted={labelsSorted}
          isOwnerLike={isOwnerLike}
          removeLabelsMutation={removeLabelsMutation}
          labelInput={labelInput}
          setLabelInput={setLabelInput}
          addLabel={addLabel}
          addLabelsMutation={addLabelsMutation}
        />

        <NoteSection
          localNote={localNote}
          noteDirty={noteDirty}
          noteMutation={noteMutation}
          isOwnerLike={isOwnerLike}
          updateNote={updateNote}
        />

        {isOwnerLike ? (
          <div className="mt-1">
            <button
              type="button"
              onClick={() => setShowArchiveConfirm(true)}
              className="w-full inline-flex items-center justify-center px-3 py-2 text-xs rounded-lg border border-[#D1D1D6] text-[#1C1C1E] hover:bg-white/60"
            >
              {isArchived ? "アーカイブ解除" : "クリエイターをアーカイブ"}
            </button>
          </div>
        ) : null}
      </div>

      <ArchiveConfirmModal
        isArchived={isArchived}
        showArchiveConfirm={showArchiveConfirm}
        setShowArchiveConfirm={setShowArchiveConfirm}
        archiveMutation={archiveMutation}
        canShowArchiveCounts={canShowArchiveCounts}
        relatedPostCount={relatedPostCount}
        latest12Count={latest12Count}
        latestHas={latestHas}
        isInstagram={isInstagram}
      />
    </div>
  );
}

export function CreatorProfile({
  creator,
  isOwnerLike,
  hideListStatusSection = false,
  contextListId,

  // ✅ list judgement workspace (list detail drawer)
  enableJudgementControls = false,
  currentJudgement,
  canEditJudgement,
  onChangeJudgement,

  // ✅ shared mode
  mode = "default", // "default" | "shared"
  publicToken,
}) {
  const isShared = mode === "shared";

  if (isShared) {
    return (
      <CreatorProfileShared
        creator={creator}
        enableJudgementControls={enableJudgementControls}
        currentJudgement={currentJudgement}
        canEditJudgement={canEditJudgement}
        onChangeJudgement={onChangeJudgement}
        publicToken={publicToken}
      />
    );
  }

  return (
    <CreatorProfileFull
      creator={creator}
      isOwnerLike={isOwnerLike}
      hideListStatusSection={hideListStatusSection}
      contextListId={contextListId}
      enableJudgementControls={enableJudgementControls}
      currentJudgement={currentJudgement}
      canEditJudgement={canEditJudgement}
      onChangeJudgement={onChangeJudgement}
    />
  );
}
