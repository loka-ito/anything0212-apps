"use client";

import { useState, useEffect, useCallback } from "react";
import { useInfluencerSearch } from "@/hooks/useInfluencerSearch";
import { SearchTab } from "@/components/InfluencerDiscovery/SearchTab";
import { HeaderBar } from "@/components/HeaderBar";

export default function SourcesPage() {
  const PERSIST_KEY = "influencerSearch.persisted";
  const ALLOWED_PLATFORMS = new Set(["instagram", "tiktok", "youtube", "x"]);
  const ALLOWED_SEARCH_TYPES = new Set(["account", "hashtag", "keyword"]);

  // NEW: show a small confirmation after starting a run (no auto navigation)
  const [lastRunId, setLastRunId] = useState(null);

  const {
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
    results,
    setResults,
    creators,
    setCreators,
    error,
    handleSearch,
    saveRef,
  } = useInfluencerSearch();

  // 初回マウント時に localStorage から復元（値だけ）。結果はこのページでは表示しない
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(PERSIST_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed) return;

      const restoredPlatform =
        typeof parsed.platform === "string"
          ? parsed.platform.trim().toLowerCase()
          : "";
      if (ALLOWED_PLATFORMS.has(restoredPlatform)) {
        setPlatform(restoredPlatform);
      }

      const restoredSearchType =
        typeof parsed.searchType === "string"
          ? parsed.searchType.trim().toLowerCase()
          : "";
      if (ALLOWED_SEARCH_TYPES.has(restoredSearchType)) {
        setSearchType(restoredSearchType);
      }
      if (typeof parsed.searchValue === "string")
        setSearchValue(parsed.searchValue);
      if (typeof parsed.resultsLimit !== "undefined")
        setResultsLimit(String(parsed.resultsLimit));
      if (parsed.hashtagMode) setHashtagMode(parsed.hashtagMode);
      if (Array.isArray(parsed.results)) setResults(parsed.results);
      if (Array.isArray(parsed.creators)) setCreators(parsed.creators);

      if (parsed.runId) {
        saveRef.current = parsed.runId;
      }
    } catch (e) {
      console.error("Failed to restore persisted search:", e);
    }
  }, []);

  // 実行→ runId を即取得（保存はバックグラウンドで進む）
  const handleSearchAndNavigate = useCallback(async () => {
    const started = await handleSearch();
    if (!started?.runId) {
      return;
    }

    const runId = started.runId;
    setLastRunId(String(runId));

    // runId を永続化
    if (typeof window !== "undefined") {
      try {
        const prevRaw = window.localStorage.getItem(PERSIST_KEY);
        const prevParsed = prevRaw ? JSON.parse(prevRaw) : {};
        const next = {
          ...(prevParsed && typeof prevParsed === "object" ? prevParsed : {}),
          platform,
          searchType,
          searchValue,
          resultsLimit,
          hashtagMode,
          // このページでは結果を表示しないので空でOK
          results: [],
          creators: [],
          runId,
        };
        window.localStorage.setItem(PERSIST_KEY, JSON.stringify(next));
      } catch (e) {
        console.error("Failed to persist runId:", e);
      }

      // NOTE: Do not auto-navigate to /contents (user requested).
    }
  }, [
    handleSearch,
    platform,
    searchType,
    searchValue,
    resultsLimit,
    hashtagMode,
  ]);

  return (
    <>
      <HeaderBar subtitle="ホーム" title="データ取得" />
      <div className="w-full px-4 sm:px-6 lg:px-10 py-8">
        <div className="mx-auto max-w-4xl">
          {/* 設定フォーム */}
          <SearchTab
            platform={platform}
            setPlatform={setPlatform}
            searchType={searchType}
            setSearchType={setSearchType}
            searchValue={searchValue}
            setSearchValue={setSearchValue}
            resultsLimit={resultsLimit}
            setResultsLimit={setResultsLimit}
            hashtagMode={hashtagMode}
            setHashtagMode={setHashtagMode}
            loading={loading}
            results={[]} // このページでは結果を表示しない
            error={error}
            hostError={null}
            handleSearch={handleSearchAndNavigate}
            handleKeyPress={(e) => {
              if (e.key === "Enter") handleSearchAndNavigate();
            }}
            isLocked={false}
          />

          {lastRunId ? (
            <div className="mt-5 rounded-2xl border border-[#E5E7EB] bg-white shadow-sm px-5 py-4 text-sm text-[#374151]">
              実行しました（runId={lastRunId}）。
              <a
                href="/contents"
                className="ml-2 text-[#007AFF] hover:underline"
              >
                コンテンツを開く
              </a>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
