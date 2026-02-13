import { useState } from "react";
import { useIconMap } from "@/hooks/useIconMap";
import { usePlatformDetection } from "@/hooks/usePlatformDetection";
import { useResultsFilters } from "@/hooks/useResultsFilters";
import { ResultsTableHeader } from "./ResultsTable/ResultsTableHeader";
import { FiltersPanel } from "./ResultsTable/FiltersPanel";
import { InstagramTableHeader } from "./ResultsTable/InstagramTableHeader";
import { InstagramTableRow } from "./ResultsTable/InstagramTableRow";
import { TikTokTableHeader } from "./ResultsTable/TikTokTableHeader";
import { TikTokTableRow } from "./ResultsTable/TikTokTableRow";
import { YouTubeTableHeader } from "./ResultsTable/YouTubeTableHeader";
import { YouTubeTableRow } from "./ResultsTable/YouTubeTableRow";
import { XTableHeader } from "./ResultsTable/XTableHeader";
import { XTableRow } from "./ResultsTable/XTableRow";

export function ResultsTable({
  results,
  onExport,
  creatorsProfiles = [],
  platform = "instagram",
}) {
  const iconMap = useIconMap(creatorsProfiles, results);
  const isTikTok = usePlatformDetection(platform, results);
  // YouTube簡易判定
  const first = results && results[0];
  const isYouTube =
    platform === "youtube" ||
    (first &&
      (first.sourcePlatform === "youtube" ||
        String(first.postUrl || first.url || "").includes("youtube.com") ||
        String(first.postUrl || first.url || "").includes("youtu.be")));
  // X (Twitter) 判定 → 専用テーブルを使用
  const isX =
    platform === "x" ||
    (first &&
      (first.sourcePlatform === "x" ||
        String(first.postUrl || first.url || "").includes("twitter.com") ||
        String(first.postUrl || first.url || "").includes("x.com")));

  const [showFilters, setShowFilters] = useState(false);
  const { filters, setFilters, clearFilters, filteredResults } =
    useResultsFilters(results, isTikTok || isX);

  const col1Width = "w-[220px] min-w-[220px] max-w-[220px]";
  const col2Width = "w-[240px] min-w-[240px] max-w-[240px]";

  return (
    <div className="bg-white rounded-xl border border-[#E5E7EB] shadow-sm">
      <ResultsTableHeader
        filteredCount={filteredResults.length}
        totalCount={results.length}
        showFilters={showFilters}
        onToggleFilters={() => setShowFilters((v) => !v)}
        onExport={onExport}
      />

      {showFilters && (
        <FiltersPanel
          filters={filters}
          setFilters={setFilters}
          clearFilters={clearFilters}
          isTikTok={isTikTok || isX}
        />
      )}

      <div className="overflow-x-auto">
        <table className="w-full">
          {isX ? (
            <>
              <XTableHeader />
              <tbody className="divide-y divide-[#E5E7EB]">
                {filteredResults.map((r, idx) => (
                  <XTableRow key={idx} result={r} />
                ))}
              </tbody>
            </>
          ) : isTikTok ? (
            <>
              <TikTokTableHeader />
              <tbody className="divide-y divide-[#E5E7EB]">
                {filteredResults.map((r, idx) => (
                  <TikTokTableRow key={idx} result={r} />
                ))}
              </tbody>
            </>
          ) : isYouTube ? (
            <>
              <YouTubeTableHeader />
              <tbody className="divide-y divide-[#E5E7EB]">
                {filteredResults.map((r, idx) => (
                  <YouTubeTableRow key={idx} result={r} />
                ))}
              </tbody>
            </>
          ) : (
            <>
              <InstagramTableHeader
                col1Width={col1Width}
                col2Width={col2Width}
              />
              <tbody className="divide-y divide-[#E5E7EB]">
                {filteredResults.map((result, index) => (
                  <InstagramTableRow
                    key={index}
                    result={result}
                    iconMap={iconMap}
                    col1Width={col1Width}
                    col2Width={col2Width}
                  />
                ))}
              </tbody>
            </>
          )}
        </table>
      </div>
    </div>
  );
}
