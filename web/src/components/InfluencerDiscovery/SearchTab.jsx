import { SearchSection } from "./SearchSection";
import { ErrorMessage } from "./ErrorMessage";

export function SearchTab({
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
  error,
  hostError,
  handleSearch,
  handleKeyPress,
  isLocked = false,
}) {
  // このページでは結果やクリエイターのタブは表示しない
  return (
    <>
      {/* LOKAトーン: 各STEPは SearchSection 側でカードとして分離 */}
      <SearchSection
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
        handleSearch={handleSearch}
        handleKeyPress={handleKeyPress}
        disabled={isLocked}
      />

      {error ? <ErrorMessage message={error} type="error" /> : null}
      {hostError ? <ErrorMessage message={hostError} type="warning" /> : null}
    </>
  );
}
