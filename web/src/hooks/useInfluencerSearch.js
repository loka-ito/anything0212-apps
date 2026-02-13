import { useState, useRef, useEffect } from "react";
import { apiFetchJson } from "@/utils/apiFetch";

export function useInfluencerSearch() {
  const [platform, setPlatform] = useState("instagram"); // instagram | tiktok | youtube | x
  const [searchType, setSearchType] = useState("account");
  const [searchValue, setSearchValue] = useState("");
  const [resultsLimit, setResultsLimit] = useState(""); // 取得件数
  const [hashtagMode, setHashtagMode] = useState("posts"); // hashtag の収集タイプ: posts | reels (instagramのみ)
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState([]);
  const [creators, setCreators] = useState([]); // 検索時に取得・確定したクリエイタープロフィール
  const [error, setError] = useState(null);
  const saveRef = useRef(null);

  // プラットフォーム変更時、検索タイプの初期値を合わせる
  useEffect(() => {
    if (platform === "instagram") {
      setSearchType((prev) =>
        prev === "hashtag" || prev === "account" ? prev : "account",
      );
    } else if (platform === "tiktok") {
      // ハッシュタグ推奨（デフォルト）
      setSearchType((prev) =>
        prev === "keyword" || prev === "hashtag" ? prev : "hashtag",
      );
      setHashtagMode("posts"); // tiktokでは未使用なので初期化
    } else if (platform === "youtube") {
      setSearchType("keyword");
      setHashtagMode("posts"); // 未使用
    } else if (platform === "x") {
      // ハッシュタグ推奨（デフォルト）
      setSearchType((prev) =>
        prev === "keyword" || prev === "hashtag" ? prev : "hashtag",
      );
      setHashtagMode("posts"); // 未使用
    }
  }, [platform]);

  // NOTE: { runId, status } を返す（run 作成に成功した場合）
  const handleSearch = async () => {
    const normalizedPlatform = String(platform || "")
      .trim()
      .toLowerCase();
    if (
      !["instagram", "tiktok", "youtube", "x"].includes(normalizedPlatform)
    ) {
      setError("プラットフォームの選択が不正です。再選択してください。");
      return null;
    }

    const rawQuery = String(searchValue || "");
    const trimmed = rawQuery.trim();

    if (normalizedPlatform === "instagram") {
      if (searchType === "account") {
        const username = trimmed.replace(/^@/, "").trim();
        if (!username) {
          setError("ユーザー名を入力してください");
          return null;
        }
      } else if (searchType === "hashtag") {
        const tag = trimmed.replace(/^#/, "").trim();
        if (!tag) {
          setError("ハッシュタグを入力してください");
          return null;
        }
      } else {
        setError("無効な検索タイプです（ページを更新してください）");
        return null;
      }
    } else {
      if (!trimmed) {
        setError("検索キーワードを入力してください");
        return null;
      }
    }

    // 取得件数のバリデーション（1以上の整数に緩和）
    const raw = String(resultsLimit || "").trim();
    if (!raw) {
      setError("取得する投稿件数を入力してください");
      return null;
    }
    const limitNum = Number(raw);
    if (
      !Number.isFinite(limitNum) ||
      limitNum < 1 ||
      !Number.isInteger(limitNum)
    ) {
      setError("取得件数は1以上の整数で入力してください");
      return null;
    }

    saveRef.current = null;
    setLoading(true);
    setError(null);
    setResults([]);
    setCreators([]);

    try {
      // ✅ Use apiFetchJson for automatic error message extraction
      const data = await apiFetchJson("/api/search-influencers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          platform: normalizedPlatform,
          type: searchType,
          query: searchValue,
          resultsLimit: limitNum,
          hashtagMode,
          saveToHistory: true,
        }),
      });

      // ✅ apiFetchJson already validated success, so data is guaranteed valid
      const runId = data?.runId;
      if (runId) {
        saveRef.current = runId;
      }

      return {
        runId: runId || null,
        status: data?.status || "running",
      };
    } catch (err) {
      console.error(err);
      // ✅ err.message is always a string (apiFetchJson guarantees this)
      setError(err.message || "検索中にエラーが発生しました");
      return null;
    } finally {
      setLoading(false);
    }
  };

  return {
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
  };
}
