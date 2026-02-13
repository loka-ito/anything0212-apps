import { TableHeader } from "./TableHeader";
import { TableRow } from "./TableRow";

const HISTORY_TABLE_FOUNDATION_CLASS = [
  "h-full min-h-0 overflow-auto relative",
  "[&_table]:w-full",
  "[&_table]:[border-collapse:separate]",
  "[&_table]:[border-spacing:0]",
  "[&_thead]:bg-gray-50",
  "[&_th]:px-4",
  "[&_th]:py-3",
  "[&_th]:text-sm",
  "[&_th]:font-bold",
  "[&_th]:text-gray-500",
  "[&_th]:uppercase",
  "[&_th]:tracking-wider",
  "[&_th]:whitespace-nowrap",
  "[&_th]:border-b",
  "[&_th]:border-gray-200",
  "[&_th]:sticky",
  "[&_th]:top-0",
  "[&_th]:z-10",
  "[&_th]:bg-gray-50",
  "[&_td]:align-middle",
  "[&_tbody]:divide-y",
  "[&_tbody]:divide-gray-200",
].join(" ");

export function CreatorsTable({
  sortedRows,
  sort,
  handleSort,
  platform = "instagram",
}) {
  return (
    <div className={HISTORY_TABLE_FOUNDATION_CLASS}>
      <table className="w-full table-auto">
        <TableHeader handleSort={handleSort} sort={sort} platform={platform} />
        <tbody className="divide-y divide-gray-200">
          {sortedRows.map((row, idx) => (
            <TableRow key={idx} row={row} platform={platform} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
