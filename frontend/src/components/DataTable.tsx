interface DataTableProps {
  columns: string[];
  rows: any[][];
  maxHeight?: string;
}

function formatCellValue(value: unknown): {
  text: string;
  isNull: boolean;
  isNumeric: boolean;
} {
  if (value === null || value === undefined) {
    return { text: 'NULL', isNull: true, isNumeric: false };
  }
  if (typeof value === 'number') {
    const formatted = Number.isInteger(value)
      ? value.toLocaleString()
      : value.toLocaleString(undefined, { maximumFractionDigits: 4 });
    return { text: formatted, isNull: false, isNumeric: true };
  }
  if (typeof value === 'boolean') {
    return { text: value ? 'true' : 'false', isNull: false, isNumeric: false };
  }
  if (typeof value === 'object') {
    return { text: JSON.stringify(value), isNull: false, isNumeric: false };
  }
  return { text: String(value), isNull: false, isNumeric: false };
}

export default function DataTable({
  columns,
  rows,
  maxHeight = '420px',
}: DataTableProps) {
  if (columns.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 py-8 text-center text-sm text-gray-500">
        No columns returned by this query.
      </div>
    );
  }

  return (
    <div
      className="overflow-auto rounded-lg border border-gray-200 bg-white shadow-sm"
      style={{ maxHeight }}
    >
      <table className="min-w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 bg-gray-100 text-xs font-semibold uppercase tracking-wider text-gray-700 shadow-[inset_0_-1px_0_0_rgba(229,231,235,1)]">
          <tr>
            <th className="w-12 border-r border-gray-200 px-3 py-3 text-center text-gray-400">
              #
            </th>
            {columns.map((col, idx) => (
              <th
                key={`${col}-${idx}`}
                className="whitespace-nowrap border-r border-gray-200 px-4 py-3 last:border-r-0"
              >
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length + 1}
                className="px-4 py-8 text-center text-sm text-gray-500"
              >
                Query executed successfully and returned 0 rows.
              </td>
            </tr>
          ) : (
            rows.map((row, rowIdx) => (
              <tr
                key={rowIdx}
                className="transition-colors odd:bg-white even:bg-gray-50/70 hover:bg-indigo-50/40"
              >
                <td className="border-r border-gray-100 px-3 py-2.5 text-center font-mono text-xs text-gray-400 tabular-nums">
                  {rowIdx + 1}
                </td>
                {columns.map((_, colIdx) => {
                  const formatted = formatCellValue(row[colIdx]);
                  return (
                    <td
                      key={colIdx}
                      className={`whitespace-nowrap border-r border-gray-100 px-4 py-2.5 last:border-r-0 ${
                        formatted.isNumeric
                          ? 'font-mono text-gray-900 tabular-nums'
                          : 'text-gray-800'
                      }`}
                    >
                      {formatted.isNull ? (
                        <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-xs italic text-gray-400">
                          NULL
                        </span>
                      ) : (
                        formatted.text
                      )}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
