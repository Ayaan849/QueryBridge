export interface SqlValidationResult {
  valid: boolean;
  reason: string;
}

const DISALLOWED_KEYWORDS =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|TRUNCATE|ATTACH|DETACH|PRAGMA|VACUUM|REINDEX)\b/i;

/**
 * Strip SQL string literals and comments before performing safety keyword checks
 * so words inside quoted values (e.g. 'delete' or '-- drop') do not cause false positives.
 */
function stripCommentsAndStrings(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/'([^']|'')*'/g, "''")
    .replace(/"([^"]|"")*"/g, '""');
}

/** Validate that a SQL string is a single non-empty read-only SELECT or WITH query. */
export function validateReadOnlySQL(sql: string): SqlValidationResult {
  const trimmed = sql.trim();
  if (!trimmed) {
    return { valid: false, reason: 'SQL query is empty.' };
  }

  const sanitized = stripCommentsAndStrings(trimmed).trim();
  const withoutTrailingSemi = sanitized.replace(/;\s*$/, '').trim();

  if (withoutTrailingSemi.includes(';')) {
    return {
      valid: false,
      reason: 'Multiple SQL statements are not allowed.',
    };
  }

  if (!/^(SELECT|WITH)\b/i.test(withoutTrailingSemi)) {
    return {
      valid: false,
      reason: 'Only read-only SELECT or WITH queries are permitted.',
    };
  }

  const forbidden = withoutTrailingSemi.match(DISALLOWED_KEYWORDS);
  if (forbidden) {
    return {
      valid: false,
      reason: `Disallowed keyword detected: ${forbidden[0].toUpperCase()}`,
    };
  }

  return { valid: true, reason: 'Valid read-only SELECT query' };
}

/** Convert query result columns and rows to an RFC-4180 CSV string and trigger browser download. */
export function exportRowsToCsv(
  columns: string[],
  rows: unknown[][],
  filename = 'querybridge-results.csv'
): void {
  const escapeCell = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    const str = String(value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headerLine = columns.map(escapeCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCell).join(','));
  const csvContent = [headerLine, ...dataLines].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Normalize accuracy values to a 0-100 percentage scale whether the backend
 * returns fractions (0.85) or percentages (85.0).
 */
export function normalizeAccuracyPct(value: number): number {
  if (Number.isNaN(value)) return 0;
  if (value > 0 && value <= 1) {
    return Number((value * 100).toFixed(1));
  }
  return Number(value.toFixed(1));
}
