import { RelatedPostsTab } from "./RelatedPostsTab";
import { Latest12Tab } from "./Latest12Tab";
import { SimilarAccountsTab } from "./SimilarAccountsTab";
import { Latest12TabReadOnly } from "./Latest12TabReadOnly";
import { SimilarAccountsTabReadOnly } from "./SimilarAccountsTabReadOnly";

export function CreatorTabs({
  creator,
  activeTab: _activeTab,
  onChangeTab: _onChangeTab,
  isOwnerLike,
  mode = "default", // "default" | "shared"
  publicToken,
}) {
  // Tabs UI is intentionally removed.
  // Keep props for compatibility with existing callers.

  const isShared = mode === "shared";

  const isInstagram = creator?.platform === "instagram";

  const latestLabel = isInstagram
    ? "直近投稿（Latest12）"
    : "直近投稿（Recent）";

  const LatestTab = isShared ? Latest12TabReadOnly : Latest12Tab;
  const SimilarTab = isShared ? SimilarAccountsTabReadOnly : SimilarAccountsTab;

  return (
    <div className="p-5 flex flex-col gap-4">
      <section className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4 flex flex-col gap-2">
        <div className="text-xs font-semibold text-[#1C1C1E]">
          {latestLabel}
        </div>
        <LatestTab
          creator={creator}
          isOwnerLike={isOwnerLike}
          mode={mode}
          publicToken={publicToken}
        />
      </section>

      <section className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4 flex flex-col gap-2">
        <div className="text-xs font-semibold text-[#1C1C1E]">関連投稿</div>
        <RelatedPostsTab
          creator={creator}
          mode={mode}
          publicToken={publicToken}
        />
      </section>

      <section className="bg-white border border-[#E5E5EA] rounded-xl shadow-sm p-4 flex flex-col gap-2">
        <div className="text-xs font-semibold text-[#1C1C1E]">
          類似アカウント
        </div>
        <SimilarTab
          creator={creator}
          isOwnerLike={isOwnerLike}
          mode={mode}
          publicToken={publicToken}
        />
      </section>
    </div>
  );
}
