"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "sidebar.isPinned";

function getInitialPinned() {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return true;
    return raw === "1";
  } catch {
    return true;
  }
}

function persistPinned(isPinned) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, isPinned ? "1" : "0");
  } catch {
    // ignore
  }
}

export default function useSidebarPinnedState() {
  const [isPinned, setIsPinned] = useState(getInitialPinned);

  useEffect(() => {
    persistPinned(isPinned);
  }, [isPinned]);

  return [isPinned, setIsPinned];
}
