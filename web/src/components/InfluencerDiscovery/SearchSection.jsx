import React from "react";
import {
  Search,
  Hash,
  AtSign,
  Film,
  Image as ImageIcon,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";

function StepHeader({ step, title }) {
  return (
    <div className="flex items-center gap-2 justify-start">
      <div className="w-7 h-7 rounded-full bg-[#F5F5F7] text-[#007AFF] border border-[#E5E7EB] flex items-center justify-center text-xs font-bold flex-shrink-0">
        {step}
      </div>
      <div className="text-sm font-semibold text-[#111827]">{title}</div>
    </div>
  );
}

function PlatformLogo({ platformKey, label }) {
  // Use Simple Icons CDN (monochrome) to avoid "old Twitter bird" and keep tone consistent.
  // NOTE: We intentionally keep everything in the same color to match LOKA's calm SaaS tone.
  const color = "111827";

  const srcMap = {
    instagram: `https://cdn.simpleicons.org/instagram/${color}`,
    tiktok: `https://cdn.simpleicons.org/tiktok/${color}`,
    youtube: `https://cdn.simpleicons.org/youtube/${color}`,
    x: `https://cdn.simpleicons.org/x/${color}`,
  };

  const src = srcMap[platformKey] || null;

  return (
    <div className="w-9 h-9 rounded-lg border border-[#E5E7EB] bg-white flex items-center justify-center flex-shrink-0">
      {src ? (
        <img
          src={src}
          alt={`${label} ロゴ`}
          className="w-5 h-5"
          style={{ objectFit: "contain" }}
        />
      ) : (
        <div className="w-5 h-5" />
      )}
    </div>
  );
}

export function SearchSection({
  platform,
  setPlatform,
  searchType,
  setSearchType,
  searchValue,
  setSearchValue,
  resultsLimit,
  setResultsLimit,
  hashtagMode,
  setHashtagMode,
  loading,
  handleSearch,
  handleKeyPress,
  disabled = false,
}) {
  const [queryTouched, setQueryTouched] = React.useState(false);
  const [limitTouched, setLimitTouched] = React.useState(false);

  // highlight required state
  const isLimitEmpty = !String(resultsLimit || "").trim();

  const isInstagram = platform === "instagram";
  const isTikTok = platform === "tiktok";
  const isX = platform === "x";

  const normalizedQuery = String(searchValue || "").trim();
  const normalizedUsername = normalizedQuery.replace(/^@/, "").trim();
  const normalizedHashtag = normalizedQuery.replace(/^#/, "").trim();

  const isQueryEmpty = isInstagram
    ? searchType === "account"
      ? !normalizedUsername
      : searchType === "hashtag"
        ? !normalizedHashtag
        : true
    : !normalizedQuery;

  const queryErrorLabel = isQueryEmpty
    ? isInstagram
      ? searchType === "account"
        ? "ユーザー名は必須です。"
        : searchType === "hashtag"
          ? "ハッシュタグは必須です。"
          : "無効な検索タイプです（ページを更新してください）"
      : "検索キーワードは必須です。"
    : null;

  const showQueryError = !disabled && queryTouched && !!queryErrorLabel;
  const showLimitError = !disabled && limitTouched && isLimitEmpty;

  const handlePlatformChange = (next) => {
    if (disabled) return;
    setPlatform(next);
    setQueryTouched(false);
    // デフォルトの検索タイプを調整
    if (next === "instagram") {
      setSearchType("account");
    } else if (next === "tiktok") {
      // ハッシュタグ推奨（デフォルト）
      setSearchType("hashtag");
    } else if (next === "youtube") {
      setSearchType("keyword");
    } else if (next === "x") {
      // ハッシュタグ推奨（デフォルト）
      setSearchType("hashtag");
    }
  };

  const onClear = () => {
    if (disabled) return;
    setSearchValue("");
    setResultsLimit("");
    if (platform === "instagram") {
      setSearchType("account");
      setHashtagMode("posts");
    } else if (platform === "tiktok") {
      setSearchType("hashtag");
    } else if (platform === "youtube") {
      setSearchType("keyword");
    } else if (platform === "x") {
      setSearchType("hashtag");
    }
    setQueryTouched(false);
    setLimitTouched(false);
  };

  const platformCards = [
    {
      key: "instagram",
      label: "Instagram",
    },
    {
      key: "tiktok",
      label: "TikTok",
    },
    { key: "youtube", label: "YouTube" },
    {
      key: "x",
      label: "X",
    },
  ];

  const inputPlaceholder = (() => {
    if (isInstagram) {
      if (searchType === "account") return "例: @username";
      return "例: #sneakers";
    }
    if (isTikTok || isX) {
      if (searchType === "hashtag") return "例: #sneakers";
      return "例: sneakers";
    }
    return "例: sneakers";
  })();

  const inputLabel = (() => {
    if (isInstagram) {
      if (searchType === "account") return "対象アカウント";
      return "ハッシュタグ";
    }
    if (isTikTok || isX) {
      if (searchType === "hashtag") return "ハッシュタグ";
      return "キーワード";
    }
    return "キーワード";
  })();

  const canRun = !loading && !disabled && !isLimitEmpty && !isQueryEmpty;

  // Apple-like: slightly larger radius + subtle shadow
  const cardBase = "bg-white rounded-2xl border border-[#E5E7EB] shadow-sm";

  return (
    <div className={disabled ? "opacity-60" : ""}>
      {/* 1 */}
      <div className={cardBase}>
        <div className="px-6 pt-5 pb-3">
          <StepHeader step={1} title="プラットフォームを選択" />
        </div>

        <div className="px-6 pb-5">
          <div className="mt-1 grid grid-cols-2 md:grid-cols-4 gap-3">
            {platformCards.map((p) => {
              const selected = platform === p.key;
              const cardSelected = "border-[#007AFF] bg-[#F5F9FF]";
              const cardUnselected =
                "border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]";
              const buttonClass = `w-full text-left rounded-2xl border px-4 py-4 transition-colors ${
                selected ? cardSelected : cardUnselected
              } ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`;

              return (
                <button
                  key={p.key}
                  onClick={() => handlePlatformChange(p.key)}
                  disabled={disabled}
                  className={buttonClass}
                  type="button"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <PlatformLogo platformKey={p.key} label={p.label} />
                      <div>
                        <div className="text-sm font-semibold text-[#111827]">
                          {p.label}
                        </div>
                        {/* NOTE: Remove sub-label/hints to keep the UI minimal */}
                      </div>
                    </div>
                    {selected ? (
                      <CheckCircle2 className="w-5 h-5 text-[#007AFF]" />
                    ) : (
                      <div className="w-5 h-5" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2 */}
      <div className={`${cardBase} mt-5`}>
        <div className="px-6 pt-5 pb-3">
          <StepHeader step={2} title="条件を設定" />
        </div>

        <div className="px-6 pb-5">
          <div className="mt-1 grid grid-cols-1 md:grid-cols-2 gap-3">
            {isInstagram ? (
              <>
                <button
                  type="button"
                  onClick={() => !disabled && setSearchType("account")}
                  disabled={disabled}
                  className={`md:col-span-2 rounded-xl border px-4 py-3 min-h-[44px] text-left transition-colors ${
                    searchType === "account"
                      ? "border-[#007AFF] bg-[#F5F9FF]"
                      : "border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 ${
                        searchType === "account"
                          ? "border-[#007AFF]"
                          : "border-[#D1D5DB]"
                      }`}
                    >
                      {searchType === "account" ? (
                        <div className="w-2.5 h-2.5 rounded-full bg-[#007AFF]" />
                      ) : null}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <AtSign className="w-4 h-4 text-[#111827]" />
                        <div className="text-sm font-semibold text-[#111827]">
                          アカウント名（タグ付け投稿）
                        </div>
                      </div>
                      {/* NOTE: remove description text */}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => !disabled && setSearchType("hashtag")}
                  disabled={disabled}
                  className={`md:col-span-2 rounded-xl border px-4 py-3 min-h-[44px] text-left transition-colors ${
                    searchType === "hashtag"
                      ? "border-[#007AFF] bg-[#F5F9FF]"
                      : "border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 ${
                        searchType === "hashtag"
                          ? "border-[#007AFF]"
                          : "border-[#D1D5DB]"
                      }`}
                    >
                      {searchType === "hashtag" ? (
                        <div className="w-2.5 h-2.5 rounded-full bg-[#007AFF]" />
                      ) : null}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Hash className="w-4 h-4 text-[#111827]" />
                        <div className="text-sm font-semibold text-[#111827]">
                          ハッシュタグ
                        </div>
                      </div>
                      {/* NOTE: remove description text */}
                    </div>
                  </div>
                </button>
              </>
            ) : isTikTok || isX ? (
              <>
                <button
                  type="button"
                  onClick={() => !disabled && setSearchType("hashtag")}
                  disabled={disabled}
                  className={`rounded-xl border px-4 py-3 min-h-[44px] text-left transition-colors ${
                    searchType === "hashtag"
                      ? "border-[#007AFF] bg-[#F5F9FF]"
                      : "border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 ${
                        searchType === "hashtag"
                          ? "border-[#007AFF]"
                          : "border-[#D1D5DB]"
                      }`}
                    >
                      {searchType === "hashtag" ? (
                        <div className="w-2.5 h-2.5 rounded-full bg-[#007AFF]" />
                      ) : null}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Hash className="w-4 h-4 text-[#111827]" />
                        <div className="text-sm font-semibold text-[#111827]">
                          ハッシュタグ
                        </div>
                      </div>
                      {/* NOTE: remove description text */}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => !disabled && setSearchType("keyword")}
                  disabled={disabled}
                  className={`rounded-xl border px-4 py-3 min-h-[44px] text-left transition-colors ${
                    searchType === "keyword"
                      ? "border-[#007AFF] bg-[#F5F9FF]"
                      : "border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 ${
                        searchType === "keyword"
                          ? "border-[#007AFF]"
                          : "border-[#D1D5DB]"
                      }`}
                    >
                      {searchType === "keyword" ? (
                        <div className="w-2.5 h-2.5 rounded-full bg-[#007AFF]" />
                      ) : null}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Search className="w-4 h-4 text-[#111827]" />
                        <div className="text-sm font-semibold text-[#111827]">
                          キーワード
                        </div>
                      </div>
                      {/* NOTE: remove description text */}
                    </div>
                  </div>
                </button>
              </>
            ) : (
              <div className="md:col-span-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 min-h-[44px]">
                <div className="h-full flex items-center gap-2">
                  <Search className="w-4 h-4 text-[#111827]" />
                  <div className="text-sm font-semibold text-[#111827]">
                    キーワード
                  </div>
                </div>
                {/* NOTE: remove description text */}
              </div>
            )}
          </div>

          {isInstagram && searchType === "hashtag" ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => !disabled && setHashtagMode("posts")}
                disabled={disabled}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors ${
                  hashtagMode === "posts"
                    ? "bg-[#F5F9FF] text-[#0B63D1] border-[#D6E7FF]"
                    : "bg-white text-[#374151] border-[#E5E7EB] hover:bg-[#F9FAFB]"
                }`}
              >
                <ImageIcon className="w-4 h-4" />
                通常投稿
              </button>
              <button
                type="button"
                onClick={() => !disabled && setHashtagMode("reels")}
                disabled={disabled}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors ${
                  hashtagMode === "reels"
                    ? "bg-[#F5F9FF] text-[#0B63D1] border-[#D6E7FF]"
                    : "bg-white text-[#374151] border-[#E5E7EB] hover:bg-[#F9FAFB]"
                }`}
              >
                <Film className="w-4 h-4" />
                リール
              </button>
            </div>
          ) : null}

          <div className="mt-4">
            <div className="text-xs font-semibold text-[#374151] mb-2">
              {inputLabel}
            </div>
            <div
              className={`h-11 flex items-center gap-3 px-3 border rounded-xl bg-white ${
                showQueryError ? "border-[#FCA5A5]" : "border-[#E5E7EB]"
              }`}
            >
              <Search className="w-5 h-5 text-[#6B7280]" strokeWidth={1.5} />
              <input
                type="text"
                className="flex-1 bg-transparent outline-none text-[15px] text-[#111827] placeholder:text-[#6B7280]"
                placeholder={inputPlaceholder}
                value={searchValue}
                onChange={(e) => {
                  setSearchValue(e.target.value);
                }}
                onBlur={() => setQueryTouched(true)}
                onKeyPress={handleKeyPress}
                disabled={disabled}
              />
            </div>
            {showQueryError ? (
              <p className="mt-2 text-sm text-[#EF4444]">{queryErrorLabel}</p>
            ) : null}
          </div>
        </div>
      </div>

      {/* 3 */}
      <div className={`${cardBase} mt-5`}>
        <div className="px-6 pt-5 pb-3">
          <StepHeader step={3} title="取得件数（上限）の設定" />
        </div>

        <div className="px-6 pb-5">
          <div className="mt-1">
            <div
              className={`h-11 flex items-center gap-3 px-3 border rounded-xl bg-white ${
                showLimitError ? "border-[#FCA5A5]" : "border-[#E5E7EB]"
              }`}
            >
              <input
                type="number"
                min="1"
                className="flex-1 bg-transparent outline-none text-[15px] text-[#111827] placeholder:text-[#6B7280]"
                placeholder="例: 100"
                value={resultsLimit}
                onChange={(e) => setResultsLimit(e.target.value)}
                onBlur={() => setLimitTouched(true)}
                onKeyPress={handleKeyPress}
                disabled={disabled}
              />
              <span className="text-sm text-[#6B7280] whitespace-nowrap">
                件
              </span>
            </div>
            {showLimitError ? (
              <p className="mt-2 text-sm text-[#EF4444]">
                取得件数は必須です。
              </p>
            ) : null}

            <div className="mt-5 flex flex-col-reverse md:flex-row gap-2 md:items-center md:justify-end">
              <button
                type="button"
                onClick={onClear}
                disabled={disabled || loading}
                className="h-11 inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F9FAFB] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-4 h-4" />
                クリア
              </button>
              <button
                type="button"
                onClick={handleSearch}
                disabled={!canRun}
                className="h-11 inline-flex items-center justify-center px-6 rounded-xl bg-[#007AFF] text-white font-medium hover:bg-[#006AE6] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                title={
                  isLimitEmpty
                    ? "取得件数を入力してください"
                    : isQueryEmpty
                      ? "検索条件を入力してください"
                      : undefined
                }
              >
                {loading ? "実行中..." : "実行"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
