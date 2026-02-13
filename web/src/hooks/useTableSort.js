import { useState, useMemo } from "react";

export function useTableSort(tableData) {
  const [sortColumn, setSortColumn] = useState(null);
  const [sortDirection, setSortDirection] = useState("asc");

  const handleSort = (columnKey) => {
    if (sortColumn === columnKey) {
      if (sortDirection === "asc") {
        setSortDirection("desc");
      } else {
        setSortColumn(null);
        setSortDirection("asc");
      }
    } else {
      setSortColumn(columnKey);
      setSortDirection("asc");
    }
  };

  const sortedData = useMemo(() => {
    if (!sortColumn) return tableData;
    return [...tableData].sort((a, b) => {
      const aValue = a?.[sortColumn];
      const bValue = b?.[sortColumn];
      if (typeof aValue === "string" && typeof bValue === "string") {
        if (aValue.includes("%") && bValue.includes("%")) {
          const aNum = parseFloat(aValue);
          const bNum = parseFloat(bValue);
          return sortDirection === "asc" ? aNum - bNum : bNum - aNum;
        }
        const aMatch = aValue?.match(/^([\d.]+)([KM])?/);
        const bMatch = bValue?.match(/^([\d.]+)([KM])?/);
        if (aMatch && bMatch) {
          let aNum = parseFloat(aMatch[1]);
          let bNum = parseFloat(bMatch[1]);
          if (aMatch[2] === "K") aNum *= 1000;
          if (aMatch[2] === "M") aNum *= 1000000;
          if (bMatch[2] === "K") bNum *= 1000;
          if (bMatch[2] === "M") bNum *= 1000000;
          return sortDirection === "asc" ? aNum - bNum : bNum - aNum;
        }
        return sortDirection === "asc"
          ? aValue.localeCompare(bValue, "ja")
          : bValue.localeCompare(aValue, "ja");
      }
      if (typeof aValue === "number" && typeof bValue === "number") {
        return sortDirection === "asc" ? aValue - bValue : bValue - aValue;
      }
      if (aValue < bValue) return sortDirection === "asc" ? -1 : 1;
      if (aValue > bValue) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });
  }, [tableData, sortColumn, sortDirection]);

  return {
    sortColumn,
    sortDirection,
    sortedData,
    handleSort,
  };
}
