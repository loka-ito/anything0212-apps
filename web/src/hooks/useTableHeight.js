import { useState, useEffect } from "react";

export function useTableHeight(containerRef) {
  const [tableHeight, setTableHeight] = useState("calc(100vh - 180px)");

  useEffect(() => {
    const updateTableHeight = () => {
      if (containerRef.current) {
        const headerHeight = 64;
        const containerPadding = 48;
        const extraMargin = 20;
        const availableHeight =
          window.innerHeight - headerHeight - containerPadding - extraMargin;
        setTableHeight(`${availableHeight}px`);
      }
    };
    updateTableHeight();
    window.addEventListener("resize", updateTableHeight);
    return () => {
      window.removeEventListener("resize", updateTableHeight);
    };
  }, [containerRef]);

  return tableHeight;
}
