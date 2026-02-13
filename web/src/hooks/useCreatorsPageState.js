import { useState } from "react";
import useSidebarPinnedState from "@/hooks/useSidebarPinnedState";

export function useCreatorsPageState() {
  const [isSidebarPinned, setIsSidebarPinned] = useSidebarPinnedState();
  const [selectedCreator, setSelectedCreator] = useState(null);
  const [drawerActiveTab, setDrawerActiveTab] = useState("related");

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [sort, setSort] = useState("followers_desc");
  const [archiveFilter, setArchiveFilter] = useState("active");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [hydrated, setHydrated] = useState(false);

  const [selectedCreatorIds, setSelectedCreatorIds] = useState([]);

  const [addToListOpen, setAddToListOpen] = useState(false);

  const [addCreatorOpen, setAddCreatorOpen] = useState(false);
  const [manualPlatform, setManualPlatform] = useState("instagram");
  const [manualUsername, setManualUsername] = useState("");
  const [manualUsernamesText, setManualUsernamesText] = useState("");
  const [manualBatchPending, setManualBatchPending] = useState(false);
  const [manualError, setManualError] = useState(null);
  const [manualResults, setManualResults] = useState([]);
  const [manualAccepted, setManualAccepted] = useState(false);
  const [highlightedCreatorId, setHighlightedCreatorId] = useState(null);

  return {
    isSidebarPinned,
    setIsSidebarPinned,
    selectedCreator,
    setSelectedCreator,
    drawerActiveTab,
    setDrawerActiveTab,
    searchInput,
    setSearchInput,
    search,
    setSearch,
    platformFilter,
    setPlatformFilter,
    sort,
    setSort,
    archiveFilter,
    setArchiveFilter,
    page,
    setPage,
    pageSize,
    setPageSize,
    hydrated,
    setHydrated,
    selectedCreatorIds,
    setSelectedCreatorIds,
    addToListOpen,
    setAddToListOpen,
    addCreatorOpen,
    setAddCreatorOpen,
    manualPlatform,
    setManualPlatform,
    manualUsername,
    setManualUsername,
    manualUsernamesText,
    setManualUsernamesText,
    manualBatchPending,
    setManualBatchPending,
    manualError,
    setManualError,
    manualResults,
    setManualResults,
    manualAccepted,
    setManualAccepted,
    highlightedCreatorId,
    setHighlightedCreatorId,
  };
}
