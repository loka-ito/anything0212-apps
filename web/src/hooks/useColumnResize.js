import { useState, useCallback, useEffect, useRef } from "react";

export function useColumnResize(tableRef) {
  const [columnWidths, setColumnWidths] = useState({});
  const [resizingColumn, setResizingColumn] = useState(null);
  const [startX, setStartX] = useState(0);
  const [startWidth, setStartWidth] = useState(0);

  const handleResizeStart = (e, columnKey) => {
    e.stopPropagation();
    const th = e.target.closest("th");
    if (!th) return;
    setResizingColumn(columnKey);
    setStartX(e.pageX);
    setStartWidth(th.offsetWidth);
    document.body.style.cursor = "col-resize";
  };

  const handleResizeMove = useCallback(
    (e) => {
      if (!resizingColumn || !tableRef.current) return;
      const table = tableRef.current;
      const diff = e.pageX - startX;
      const newWidth = Math.max(100, startWidth + diff);
      setColumnWidths((prev) => ({
        ...prev,
        [resizingColumn]: newWidth,
      }));
      const cells = table.querySelectorAll(
        `th[data-column="${resizingColumn}"], td[data-column="${resizingColumn}"]`,
      );
      cells.forEach((cell) => {
        cell.style.width = `${newWidth}px`;
        cell.style.minWidth = `${newWidth}px`;
        cell.style.maxWidth = `${newWidth}px`;
      });
    },
    [resizingColumn, startX, startWidth, tableRef],
  );

  const handleResizeEnd = useCallback(() => {
    setResizingColumn(null);
    document.body.style.cursor = "default";
  }, []);

  useEffect(() => {
    if (resizingColumn) {
      window.addEventListener("mousemove", handleResizeMove);
      window.addEventListener("mouseup", handleResizeEnd);
      return () => {
        window.removeEventListener("mousemove", handleResizeMove);
        window.removeEventListener("mouseup", handleResizeEnd);
      };
    }
  }, [resizingColumn, handleResizeMove, handleResizeEnd]);

  return {
    columnWidths,
    handleResizeStart,
  };
}
