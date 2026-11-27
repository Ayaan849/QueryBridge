import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  Play,
  Trash2,
  XCircle,
} from 'lucide-react';

interface SQLDisplayProps {
  sql: string;
  onCopy?: () => void;
  editable?: boolean;
  onEdit?: (newSql: string) => void;
  onRun?: () => void;
  onClear?: () => void;
  validationStatus?: 'valid' | 'invalid' | boolean | null;
  validationMessage?: string;
  isRunning?: boolean;
  compact?: boolean;
}

const SQL_KEYWORDS = new Set([
  'SELECT',
  'FROM',
  'WHERE',
  'JOIN',
  'INNER',
  'LEFT',
  'RIGHT',
  'FULL',
  'OUTER',
  'CROSS',
  'ON',
  'AS',
  'AND',
  'OR',
  'NOT',
  'IN',
  'IS',
  'NULL',
  'TRUE',
  'FALSE',
  'GROUP',
  'BY',
  'ORDER',
  'ASC',
  'DESC',
  'HAVING',
  'LIMIT',
  'OFFSET',
  'DISTINCT',
  'UNION',
  'ALL',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'BETWEEN',
  'LIKE',
  'GLOB',
  'EXISTS',
  'WITH',
  'OVER',
  'PARTITION',
  'ROWS',
  'RANGE',
  'CAST',
  'COUNT',
  'SUM',
  'AVG',
  'MIN',
  'MAX',
  'COALESCE',
  'IFNULL',
  'NULLIF',
  'ROUND',
  'STRFTIME',
  'DATE',
  'DATETIME',
  'LOWER',
  'UPPER',
  'LENGTH',
  'SUBSTR',
  'TRIM',
  'ABS',
  'INTO',
  'VALUES',
  'INSERT',
  'UPDATE',
  'DELETE',
  'DROP',
  'ALTER',
  'CREATE',
]);

const TOKEN_REGEX =
  /(\/\*[\s\S]*?\*\/|--[^\n]*|'(?:''|[^'])*'|"(?:""|[^"])*"|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

function highlightSql(sql: string): ReactNode[] {
  if (!sql) return [];
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  TOKEN_REGEX.lastIndex = 0;
  while ((match = TOKEN_REGEX.exec(sql)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(sql.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith('--') || token.startsWith('/*')) {
      nodes.push(
        <span key={keyIdx++} className="italic text-gray-500">
          {token}
        </span>
      );
    } else if (token.startsWith("'")) {
      nodes.push(
        <span key={keyIdx++} className="text-amber-300">
          {token}
        </span>
      );
    } else if (token.startsWith('"')) {
      nodes.push(
        <span key={keyIdx++} className="text-teal-300">
          {token}
        </span>
      );
    } else if (/^\d/.test(token)) {
      nodes.push(
        <span key={keyIdx++} className="text-purple-300">
          {token}
        </span>
      );
    } else if (SQL_KEYWORDS.has(token.toUpperCase())) {
      nodes.push(
        <span key={keyIdx++} className="font-semibold text-sky-400">
          {token}
        </span>
      );
    } else {
      nodes.push(
        <span key={keyIdx++} className="text-green-400">
          {token}
        </span>
      );
    }

    lastIndex = TOKEN_REGEX.lastIndex;
  }

  if (lastIndex < sql.length) {
    nodes.push(sql.slice(lastIndex));
  }

  return nodes;
}

export default function SQLDisplay({
  sql,
  onCopy,
  editable = false,
  onEdit,
  onRun,
  onClear,
  validationStatus = null,
  validationMessage,
  isRunning = false,
  compact = false,
}: SQLDisplayProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!editable) {
      setIsEditing(false);
    }
  }, [editable]);

  const highlightedTokens = useMemo(() => highlightSql(sql), [sql]);

  const normalizedValid =
    validationStatus === null
      ? null
      : validationStatus === true || validationStatus === 'valid';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(sql);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = sql;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    onCopy?.();
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {normalizedValid !== null && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                normalizedValid
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                  : 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20'
              }`}
              title={validationMessage}
            >
              {normalizedValid ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <XCircle className="h-3.5 w-3.5 text-red-600" />
              )}
              {validationMessage ||
                (normalizedValid ? 'Valid Read-Only SQL' : 'Invalid SQL')}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            disabled={!sql.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span className="text-emerald-700">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-gray-500" />
                <span>Copy</span>
              </>
            )}
          </button>

          {editable && (
            <button
              type="button"
              onClick={() => setIsEditing((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium shadow-sm transition ${
                isEditing
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              {isEditing ? (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>Preview</span>
                </>
              ) : (
                <>
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit SQL</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Code block or Editor */}
      {isEditing && editable ? (
        <textarea
          value={sql}
          onChange={(e) => onEdit?.(e.target.value)}
          rows={Math.max(5, Math.min(14, sql.split('\n').length + 1))}
          spellCheck={false}
          aria-label="Edit SQL query"
          className="w-full rounded-lg border border-indigo-500 bg-gray-900 p-4 font-mono text-sm leading-relaxed text-green-400 shadow-inner focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      ) : (
        <pre
          className={`overflow-x-auto rounded-lg bg-gray-900 font-mono text-sm leading-relaxed text-green-400 shadow-inner ${
            compact ? 'p-3 text-xs' : 'p-4'
          }`}
        >
          <code className="whitespace-pre-wrap break-words">
            {sql ? highlightedTokens : '-- No SQL generated'}
          </code>
        </pre>
      )}

      {/* Action Footer */}
      {(onRun || onClear) && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {onRun && (
            <button
              type="button"
              onClick={onRun}
              disabled={isRunning || !sql.trim() || normalizedValid === false}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{isRunning ? 'Running Query...' : 'Run Query'}</span>
            </button>
          )}
          {onClear && (
            <button
              type="button"
              onClick={onClear}
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4 text-gray-500" />
              <span>Clear</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
