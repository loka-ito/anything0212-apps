import { useState, useMemo, useEffect, useCallback } from "react";

export function useCreatorSelection({ creatorIds }) {
  const [selectedCreatorIds, setSelectedCreatorIds] = useState([]);

  const selectedSet = useMemo(
    () => new Set((selectedCreatorIds || []).filter(Boolean)),
    [selectedCreatorIds],
  );

  // 現ページに無いIDは選択から落とす（ページ跨ぎ選択は一旦しない）
  // ✅ 重要: 「内容が同じなら state 更新しない」ガードを入れて無限ループを防ぐ
  useEffect(() => {
    setSelectedCreatorIds((prev) => {
      const prevArr = Array.isArray(prev) ? prev : [];
      const idsArr = Array.isArray(creatorIds) ? creatorIds : [];
      const idSet = new Set(idsArr);

      // prev の順序を保ったまま、現ページに存在するものだけ残す
      const next = prevArr.filter((id) => idSet.has(id));

      // ✅ 内容が同じなら prev を返す（新しい配列参照を返さない）
      if (next.length === prevArr.length) {
        let same = true;
        for (let i = 0; i < next.length; i += 1) {
          if (next[i] !== prevArr[i]) {
            same = false;
            break;
          }
        }
        if (same) return prevArr;
      }

      return next;
    });
  }, [creatorIds]);

  const toggleSelect = useCallback((creatorId) => {
    setSelectedCreatorIds((prev) => {
      const prevArr = Array.isArray(prev) ? prev : [];
      const set = new Set(prevArr);
      if (set.has(creatorId)) {
        set.delete(creatorId);
      } else {
        set.add(creatorId);
      }
      return Array.from(set);
    });
  }, []);

  const toggleSelectAll = useCallback((ids, isAllSelected) => {
    const list = Array.isArray(ids) ? ids : [];
    if (list.length === 0) return;

    if (isAllSelected) {
      setSelectedCreatorIds((prev) =>
        Array.isArray(prev) && prev.length === 0 ? prev : [],
      );
      return;
    }

    // ✅ 同値なら更新しない（参照維持）
    setSelectedCreatorIds((prev) => {
      const prevArr = Array.isArray(prev) ? prev : [];
      if (prevArr.length === list.length) {
        let same = true;
        for (let i = 0; i < list.length; i += 1) {
          if (prevArr[i] !== list[i]) {
            same = false;
            break;
          }
        }
        if (same) return prevArr;
      }
      return list;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedCreatorIds((prev) =>
      Array.isArray(prev) && prev.length === 0 ? prev : [],
    );
  }, []);

  return {
    selectedCreatorIds,
    setSelectedCreatorIds,
    selectedSet,
    selectedCount: selectedSet.size,
    toggleSelect,
    toggleSelectAll,
    clearSelection,
  };
}
