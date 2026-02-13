export function FiltersPanel({ filters, setFilters, clearFilters, isTikTok }) {
  return (
    <div className="p-4 border-b border-[#E5E7EB] grid grid-cols-1 md:grid-cols-4 gap-3">
      <div>
        <label className="block text-xs text-[#6B7280]">投稿者</label>
        <input
          className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
          value={filters.username}
          onChange={(e) =>
            setFilters((f) => ({ ...f, username: e.target.value }))
          }
          placeholder="@username"
        />
      </div>
      <div className="md:col-span-2">
        <label className="block text-xs text-[#6B7280]">本文</label>
        <input
          className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
          value={filters.caption}
          onChange={(e) =>
            setFilters((f) => ({ ...f, caption: e.target.value }))
          }
          placeholder="キーワード"
        />
      </div>
      <div className="flex gap-2">
        <div className="flex-1">
          <label className="block text-xs text-[#6B7280]">日付(自)</label>
          <input
            type="date"
            className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
            value={filters.dateFrom}
            onChange={(e) =>
              setFilters((f) => ({ ...f, dateFrom: e.target.value }))
            }
          />
        </div>
        <div className="flex-1">
          <label className="block text-xs text-[#6B7280]">日付(至)</label>
          <input
            type="date"
            className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
            value={filters.dateTo}
            onChange={(e) =>
              setFilters((f) => ({ ...f, dateTo: e.target.value }))
            }
          />
        </div>
      </div>

      {!isTikTok && (
        <>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                いいね 最小
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.likesMin}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, likesMin: e.target.value }))
                }
                placeholder="0"
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                いいね 最大
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.likesMax}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, likesMax: e.target.value }))
                }
                placeholder=""
              />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                コメント 最小
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.commentsMin}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, commentsMin: e.target.value }))
                }
                placeholder="0"
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-[#6B7280]">
                コメント 最大
              </label>
              <input
                inputMode="numeric"
                className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
                value={filters.commentsMax}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, commentsMax: e.target.value }))
                }
                placeholder=""
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#6B7280]">タイプ</label>
            <select
              className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
              value={filters.type}
              onChange={(e) =>
                setFilters((f) => ({ ...f, type: e.target.value }))
              }
            >
              <option value="all">すべて</option>
              <option value="GraphImage">GraphImage</option>
              <option value="GraphVideo">GraphVideo</option>
              <option value="GraphSidecar">GraphSidecar</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#6B7280]">フォーマット</label>
            <select
              className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
              value={filters.format}
              onChange={(e) =>
                setFilters((f) => ({ ...f, format: e.target.value }))
              }
            >
              <option value="all">すべて</option>
              <option value="Photo">Photo</option>
              <option value="Video">Video</option>
              <option value="Carousel">Carousel</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#6B7280]">広告</label>
            <select
              className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
              value={filters.sponsored}
              onChange={(e) =>
                setFilters((f) => ({ ...f, sponsored: e.target.value }))
              }
            >
              <option value="all">すべて</option>
              <option value="yes">スポンサーのみ</option>
              <option value="no">非広告のみ</option>
            </select>
          </div>
        </>
      )}

      <div>
        <label className="block text-xs text-[#6B7280]">ハッシュタグ</label>
        <input
          className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
          value={filters.hashtags}
          onChange={(e) =>
            setFilters((f) => ({ ...f, hashtags: e.target.value }))
          }
          placeholder="#tag"
        />
      </div>
      <div>
        <label className="block text-xs text-[#6B7280]">メンション</label>
        <input
          className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
          value={filters.mentions}
          onChange={(e) =>
            setFilters((f) => ({ ...f, mentions: e.target.value }))
          }
          placeholder="@user"
        />
      </div>
      <div>
        <label className="block text-xs text-[#6B7280]">タグ付け</label>
        <input
          className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
          value={filters.tagged}
          onChange={(e) =>
            setFilters((f) => ({ ...f, tagged: e.target.value }))
          }
          placeholder="@brand"
        />
      </div>
      <div>
        <label className="block text-xs text-[#6B7280]">位置情報</label>
        <input
          className="mt-1 w-full border border-[#E5E7EB] rounded-md text-sm px-2 py-1.5"
          value={filters.location}
          onChange={(e) =>
            setFilters((f) => ({ ...f, location: e.target.value }))
          }
          placeholder="Tokyo"
        />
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
  );
}
