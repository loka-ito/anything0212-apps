import { Download } from "lucide-react";
import { exportToCSV } from "@/utils/csvExport";
import { useCreatorsData } from "@/hooks/useCreatorsData";
import { useCreatorsSort } from "@/hooks/useCreatorsSort";
import { CreatorsTable } from "./CreatorsTable/CreatorsTable";
import { useMemo, useState } from "react";

export function CreatorsTab({
  profiles = [],
  relatedPosts = [],
  loading,
  error,
  onExport,
  platform = "instagram",
}) {
  const baseRows = useCreatorsData(profiles, relatedPosts);
  const effectiveRows = baseRows || [];

  // Filters
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({
    username: "",
    fullName: "",
    biography: "",
    followersMin: "",
    followersMax: "",
    followsMin: "",
    followsMax: "",
    ffMin: "",
    ffMax: "",
    relatedCountMin: "",
    relatedCountMax: "",
    relatedAtFrom: "",
    relatedAtTo: "",
    relAvgEngMin: "",
    relAvgEngMax: "",
    relAvgEngRateMin: "",
    relAvgEngRateMax: "",
    lpAvgEngMin: "",
    lpAvgEngMax: "",
    lpAvgEngRateMin: "",
    lpAvgEngRateMax: "",
  });
  const clearFilters = () =>
    setFilters({
      username: "",
      fullName: "",
      biography: "",
      followersMin: "",
      followersMax: "",
      followsMin: "",
      followsMax: "",
      ffMin: "",
      ffMax: "",
      relatedCountMin: "",
      relatedCountMax: "",
      relatedAtFrom: "",
      relatedAtTo: "",
      relAvgEngMin: "",
      relAvgEngMax: "",
      relAvgEngRateMin: "",
      relAvgEngRateMax: "",
      lpAvgEngMin: "",
      lpAvgEngMax: "",
      lpAvgEngRateMin: "",
      lpAvgEngRateMax: "",
    });

  const num = (v) => Number(v ?? 0) || 0;
  const inc = (a, b) =>
    (a || "").toLowerCase().includes((b || "").toLowerCase());

  const filteredRows = useMemo(() => {
    const f = filters;
    const fromTs = f.relatedAtFrom ? new Date(f.relatedAtFrom).getTime() : null;
    const toTs = f.relatedAtTo ? new Date(f.relatedAtTo).getTime() : null;

    return (effectiveRows || []).filter((r) => {
      if (f.username && !inc(r.username, f.username)) return false;
      if (f.fullName && !inc(r.fullName, f.fullName)) return false;
      if (f.biography && !inc(r.biography, f.biography)) return false;

      if (
        f.followersMin !== "" &&
        num(r.followersCount) < Number(f.followersMin)
      )
        return false;
      if (
        f.followersMax !== "" &&
        num(r.followersCount) > Number(f.followersMax)
      )
        return false;
      if (f.followsMin !== "" && num(r.followsCount) < Number(f.followsMin))
        return false;
      if (f.followsMax !== "" && num(r.followsCount) > Number(f.followsMax))
        return false;

      const ff = r.ffRatio == null ? null : Number(r.ffRatio);
      if (f.ffMin !== "" && (ff == null || ff < Number(f.ffMin))) return false;
      if (f.ffMax !== "" && (ff == null || ff > Number(f.ffMax))) return false;

      if (
        f.relatedCountMin !== "" &&
        num(r.relatedPostsCount) < Number(f.relatedCountMin)
      )
        return false;
      if (
        f.relatedCountMax !== "" &&
        num(r.relatedPostsCount) > Number(f.relatedCountMax)
      )
        return false;

      if (fromTs || toTs) {
        const ts = r.latestRelatedPostAt
          ? new Date(r.latestRelatedPostAt).getTime()
          : null;
        if (fromTs && (!ts || ts < fromTs)) return false;
        if (toTs && (!ts || ts > toTs)) return false;
      }

      if (
        f.relAvgEngMin !== "" &&
        num(r.relatedAvgEng) < Number(f.relAvgEngMin)
      )
        return false;
      if (
        f.relAvgEngMax !== "" &&
        num(r.relatedAvgEng) > Number(f.relAvgEngMax)
      )
        return false;

      const relRate =
        r.relatedAvgEngRate == null ? null : Number(r.relatedAvgEngRate);
      if (
        f.relAvgEngRateMin !== "" &&
        (relRate == null || relRate < Number(f.relAvgEngRateMin))
      )
        return false;
      if (
        f.relAvgEngRateMax !== "" &&
        (relRate == null || relRate > Number(f.relAvgEngRateMax))
      )
        return false;

      if (f.lpAvgEngMin !== "" && num(r.latestAvgEng) < Number(f.lpAvgEngMin))
        return false;
      if (f.lpAvgEngMax !== "" && num(r.latestAvgEng) > Number(f.lpAvgEngMax))
        return false;

      const lpRate =
        r.latestAvgEngRate == null ? null : Number(r.latestAvgEngRate);
      if (
        f.lpAvgEngRateMin !== "" &&
        (lpRate == null || lpRate < Number(f.lpAvgEngRateMin))
      )
        return false;
      if (
        f.lpAvgEngRateMax !== "" &&
        (lpRate == null || lpRate > Number(f.lpAvgEngRateMax))
      )
        return false;

      return true;
    });
  }, [effectiveRows, filters]);

  const { sortedRows, sort, handleSort } = useCreatorsSort(filteredRows);

  const handleExport = () => {
    if (typeof onExport === "function") {
      onExport(sortedRows);
      return;
    }
    exportToCSV(sortedRows, "creators");
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5E7EB] shadow-sm">
      <div className="p-6 border-b border-[#E5E7EB] flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-lg font-semibold text-[#111827]">
          クリエイターデータ ({sortedRows.length}/{effectiveRows.length}件)
        </h2>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowFilters((v) => !v)}
            className="px-3 py-2 text-sm rounded-lg border border-[#E5E7EB] text-[#374151] bg-white hover:bg-[#F9FAFB]"
          >
            🔍 フィルター{showFilters ? "を隠す" : "を表示"}
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#2563EB] hover:bg-[#EFF6FF] rounded-lg transition-colors"
            disabled={loading || sortedRows.length === 0}
          >
            <Download className="w-4 h-4" strokeWidth={2} />
            CSVエクスポート
          </button>
        </div>
      </div>

      {showFilters && (
        <div className="p-4 border-b border-[#E5E7EB] grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-[#6B7280]">ユーザー名</label>
            <input
              className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
              value={filters.username}
              onChange={(e) =>
                setFilters((f) => ({ ...f, username: e.target.value }))
              }
              placeholder="@username"
            />
          </div>
          <div>
            <label className="block text-xs text-[#6B7280]">氏名</label>
            <input
              className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
              value={filters.fullName}
              onChange={(e) =>
                setFilters((f) => ({ ...f, fullName: e.target.value }))
              }
              placeholder="名前"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-[#6B7280]">バイオ</label>
            <input
              className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
              value={filters.biography}
              onChange={(e) =>
                setFilters((f) => ({ ...f, biography: e.target.value }))
              }
              placeholder="キーワード"
            />
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                フォロワー 最小
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.followersMin}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, followersMin: e.target.value }))
                }
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                フォロワー 最大
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.followersMax}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, followersMax: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                フォロー 最小
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.followsMin}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, followsMin: e.target.value }))
                }
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                フォロー 最大
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.followsMax}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, followsMax: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">FF 最小</label>
              <input
                inputMode="decimal"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.ffMin}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, ffMin: e.target.value }))
                }
                placeholder="例: 1.5"
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">FF 最大</label>
              <input
                inputMode="decimal"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.ffMax}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, ffMax: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                関連投稿数 最小
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.relatedCountMin}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, relatedCountMin: e.target.value }))
                }
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                関連投稿数 最大
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.relatedCountMax}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, relatedCountMax: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                関連投稿(自)
              </label>
              <input
                type="date"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.relatedAtFrom}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, relatedAtFrom: e.target.value }))
                }
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                関連投稿(至)
              </label>
              <input
                type="date"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.relatedAtTo}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, relatedAtTo: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                関連平均ENG 最小
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.relAvgEngMin}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, relAvgEngMin: e.target.value }))
                }
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                関連平均ENG 最大
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.relAvgEngMax}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, relAvgEngMax: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                関連平均ENG率 最小
              </label>
              <input
                inputMode="decimal"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.relAvgEngRateMin}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    relAvgEngRateMin: e.target.value,
                  }))
                }
                placeholder="例: 0.005"
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                関連平均ENG率 最大
              </label>
              <input
                inputMode="decimal"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.relAvgEngRateMax}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    relAvgEngRateMax: e.target.value,
                  }))
                }
              />
            </div>
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                最新平均ENG 最小
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.lpAvgEngMin}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, lpAvgEngMin: e.target.value }))
                }
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                最新平均ENG 最大
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.lpAvgEngMax}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, lpAvgEngMax: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                最新平均ENG率 最小
              </label>
              <input
                inputMode="decimal"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.lpAvgEngRateMin}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, lpAvgEngRateMin: e.target.value }))
                }
                placeholder="例: 0.005"
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                最新平均ENG率 最大
              </label>
              <input
                inputMode="decimal"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.lpAvgEngRateMax}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, lpAvgEngRateMax: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="self-end">
            <button
              onClick={clearFilters}
              className="w-full px-3 py-2 text-sm rounded-md border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]"
            >
              すべてクリア
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 text-sm text-[#B91C1C] bg-[#FEF2F2] border-t border-[#FCA5A5]">
          {String(error)}
        </div>
      )}

      {loading && (
        <div className="p-6 text-sm text-[#6B7280]">読み込み中...</div>
      )}

      {!loading && sortedRows.length === 0 && !error && (
        <div className="p-6 text-sm text-[#6B7280]">
          表示できるクリエイターデータがありません。まず検索して投稿者を取得してください。
        </div>
      )}

      {sortedRows.length > 0 && (
        <CreatorsTable
          sortedRows={sortedRows}
          sort={sort}
          handleSort={handleSort}
          platform={platform}
        />
      )}
    </div>
  );
}
