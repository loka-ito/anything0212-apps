export function SortIcon({ col, sort }) {
  if (sort.key !== col) return null;
  return (
    <span className="ml-1 text-[#6B7280]">
      {sort.dir === "asc" ? "▲" : "▼"}
    </span>
  );
}
