"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetchJson } from "@/utils/apiFetch";

function CheckIcon({ className = "" }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function ChevronDownIcon({ className = "" }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function SearchIcon({ className = "" }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

function CloseIcon({ className = "" }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function truncateText(text, maxLen) {
  const s = (text ?? "").toString();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(0, maxLen - 1))}…`;
}

function normalizeForSearch(value) {
  return (value ?? "").toString().toLowerCase();
}

function buildPlatformLabel(platform) {
  const p = (platform ?? "").toString().toLowerCase();
  if (p === "instagram") return "Instagram";
  if (p === "tiktok") return "TikTok";
  if (p === "youtube") return "YouTube";
  if (p === "x") return "X";
  return platform ? String(platform) : "-";
}

function buildRunLabel(run) {
  const id = run?.id != null ? String(run.id) : "";
  const platform = buildPlatformLabel(run?.platform);
  const query = truncateText(
    run?.search_query ? String(run.search_query) : "",
    30,
  );

  if (!id) {
    return "すべてのRUN";
  }

  return `#${id} / ${platform} / ${query}`;
}

export default function RunCombobox({
  value,
  onChange,
  setPage,
  className,
  excludeManualRegister = false,
}) {
  const [open, setOpen] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const rootRef = useRef(null);
  const inputRef = useRef(null);

  const selectLikeClassName =
    className || "h-9 text-xs border border-[#E5E7EB] rounded-md px-2 bg-white";

  const runsQuery = useQuery({
    queryKey: ["historyRuns", 200, excludeManualRegister ? "no-manual" : "all"],
    queryFn: async () => {
      // IMPORTANT: match real response shape. /api/history returns: { runs: [...] }
      const json = await apiFetchJson("/api/history?limit=200");
      const runsRaw = Array.isArray(json?.runs) ? json.runs : [];
      const runs = excludeManualRegister
        ? runsRaw.filter(
            (run) =>
              String(run?.search_type || "").toLowerCase() !==
              "manual_register",
          )
        : runsRaw;
      return runs;
    },
    staleTime: 30 * 1000,
  });

  const runs = runsQuery.data || [];

  const selectedRun = useMemo(() => {
    if (!value || value === "all") return null;
    const wanted = String(value);
    return runs.find((r) => String(r?.id) === wanted) || null;
  }, [runs, value]);

  const selectedLabel = useMemo(() => {
    if (!selectedRun) return "すべてのRUN";
    return buildRunLabel(selectedRun);
  }, [selectedRun]);

  const close = useCallback(() => {
    setOpen(false);
    setInputValue("");
  }, []);

  useEffect(() => {
    if (!open) return;

    const t = setTimeout(() => {
      if (inputRef.current) inputRef.current.focus();
    }, 0);

    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    const handleMouseDown = (e) => {
      if (!open) return;
      if (!rootRef.current) return;
      if (rootRef.current.contains(e.target)) return;
      close();
    };

    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [open, close]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (!open) return;
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  const filteredRuns = useMemo(() => {
    const q = normalizeForSearch(inputValue).trim();

    if (!q) {
      return runs.slice(0, 10);
    }

    const out = [];
    for (const r of runs) {
      const haystack = [
        normalizeForSearch(r?.id),
        normalizeForSearch(r?.platform),
        normalizeForSearch(r?.search_query),
      ].join(" ");

      if (haystack.includes(q)) {
        out.push(r);
        if (out.length >= 50) break;
      }
    }

    return out;
  }, [runs, inputValue]);

  const handleSelectAll = useCallback(() => {
    onChange("all");
    if (typeof setPage === "function") setPage(1);
    close();
  }, [onChange, setPage, close]);

  const handleSelectRun = useCallback(
    (run) => {
      const next = run?.id != null ? String(run.id) : "all";
      onChange(next);
      if (typeof setPage === "function") setPage(1);
      close();
    },
    [onChange, setPage, close],
  );

  const loading = runsQuery.isLoading;
  const error = runsQuery.error;
  const errorText = error
    ? String(error.message || "RUN一覧の取得に失敗しました")
    : null;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`${selectLikeClassName} w-[280px] sm:w-[320px] flex items-center justify-between gap-2 text-left`}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="truncate">{selectedLabel}</span>
        <ChevronDownIcon className="shrink-0 text-[#6B7280]" />
      </button>

      {open ? (
        <div className="absolute z-[80] mt-2 w-[320px] max-w-[calc(100vw-32px)] rounded-xl border border-[#E5E7EB] bg-white shadow-lg">
          <div className="p-2 border-b border-[#E5E7EB]">
            <div className="flex items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-2">
              <SearchIcon className="text-[#6B7280]" />
              <input
                ref={inputRef}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="RUNを検索（runId / platform / query）"
                className="h-9 w-full text-xs outline-none"
              />
              {inputValue ? (
                <button
                  type="button"
                  onClick={() => setInputValue("")}
                  className="h-8 w-8 flex items-center justify-center"
                  aria-label="検索をクリア"
                >
                  <CloseIcon className="text-[#9CA3AF]" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="max-h-[320px] overflow-auto p-1">
            <button
              type="button"
              onClick={handleSelectAll}
              className="w-full px-3 py-2 rounded-lg text-left text-xs hover:bg-[#F9FAFB] flex items-center justify-between gap-2"
            >
              <span className="truncate">すべてのRUN</span>
              {(!value || value === "all") && (
                <CheckIcon className="text-[#007AFF]" />
              )}
            </button>

            <div className="my-1 h-px bg-[#E5E7EB]" />

            {loading ? (
              <div className="px-3 py-2 text-xs text-[#6B7280]">
                読み込み中...
              </div>
            ) : errorText ? (
              <div className="px-3 py-2 text-xs text-red-600">{errorText}</div>
            ) : filteredRuns.length === 0 ? (
              <div className="px-3 py-2 text-xs text-[#6B7280]">
                該当するRUNがありません
              </div>
            ) : (
              filteredRuns.map((r) => {
                const id = r?.id != null ? String(r.id) : "";
                const rowLabel = buildRunLabel(r);
                const isSelected = !!id && value && String(value) === id;

                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectRun(r)}
                    className="w-full px-3 py-2 rounded-lg text-left text-xs hover:bg-[#F9FAFB] flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{rowLabel}</span>
                    {isSelected ? (
                      <CheckIcon className="text-[#007AFF]" />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
