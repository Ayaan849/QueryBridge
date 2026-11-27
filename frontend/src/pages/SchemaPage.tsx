import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Database,
  Key,
  Link2,
  RefreshCw,
  Table2,
} from 'lucide-react';
import LoadingSpinner from '@/components/LoadingSpinner';
import { getSchema } from '@/services/api';
import type { SchemaInfo } from '@/types';

export default function SchemaPage() {
  const [schema, setSchema] = useState<SchemaInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedTables, setExpandedTables] = useState<Set<string>>(new Set());

  const loadSchema = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getSchema();
      setSchema(data);
      setExpandedTables(new Set(data.tables.map((t) => t.name)));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load database schema.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSchema();
  }, [loadSchema]);

  const toggleTable = (tableName: string) => {
    setExpandedTables((prev) => {
      const next = new Set(prev);
      if (next.has(tableName)) {
        next.delete(tableName);
      } else {
        next.add(tableName);
      }
      return next;
    });
  };

  const expandAll = () => {
    if (!schema) return;
    setExpandedTables(new Set(schema.tables.map((t) => t.name)));
  };

  const collapseAll = () => {
    setExpandedTables(new Set());
  };

  if (loading) {
    return <LoadingSpinner message="Loading database schema..." size="lg" />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Database Schema
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Inspect tables, columns, primary keys, foreign key relationships,
            and business definitions used by QueryBridge.
          </p>
        </div>

        {schema && schema.tables.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={expandAll}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm transition hover:bg-gray-50"
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm transition hover:bg-gray-50"
            >
              Collapse All
            </button>
          </div>
        )}
      </div>

      {/* Error State */}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-800">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadSchema()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-red-700 shadow-sm ring-1 ring-red-200 transition hover:bg-red-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {schema && (
        <>
          {/* Business Definitions Card */}
          <section className="rounded-xl border border-indigo-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2.5 border-b border-gray-100 pb-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <BookOpen className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-gray-900">
                  Business Definitions & Metric Rules
                </h2>
                <p className="text-xs text-gray-500">
                  Domain context injected into enhanced prompts for accurate SQL
                  generation
                </p>
              </div>
            </div>

            {schema.business_definitions.length === 0 ? (
              <p className="mt-4 text-sm text-gray-500">
                No business definitions configured.
              </p>
            ) : (
              <ul className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {schema.business_definitions.map((definition, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 rounded-lg border border-gray-100 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-700"
                  >
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                    <span>{definition}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Tables Section */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-600">
              <Database className="h-4 w-4 text-gray-500" />
              <span>
                {schema.tables.length} Table
                {schema.tables.length === 1 ? '' : 's'} in Database
              </span>
            </div>

            {schema.tables.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-300 bg-white py-12 text-center text-sm text-gray-500">
                No tables found in the database.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {schema.tables.map((table) => {
                  const isExpanded = expandedTables.has(table.name);
                  return (
                    <div
                      key={table.name}
                      className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
                    >
                      {/* Table Header Button */}
                      <button
                        type="button"
                        onClick={() => toggleTable(table.name)}
                        aria-expanded={isExpanded}
                        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-gray-50"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                            <Table2 className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="font-mono text-base font-bold text-gray-900">
                              {table.name}
                            </h3>
                            <p className="text-xs text-gray-500">
                              {table.columns.length} column
                              {table.columns.length === 1 ? '' : 's'}
                              {table.foreign_keys.length > 0 &&
                                ` • ${table.foreign_keys.length} foreign key${
                                  table.foreign_keys.length === 1 ? '' : 's'
                                }`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 text-gray-400">
                          {isExpanded ? (
                            <ChevronDown className="h-5 w-5" />
                          ) : (
                            <ChevronRight className="h-5 w-5" />
                          )}
                        </div>
                      </button>

                      {/* Expandable Body */}
                      {isExpanded && (
                        <div className="border-t border-gray-200 bg-gray-50/40 px-5 py-4 space-y-4">
                          {/* Columns Table */}
                          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
                            <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
                              <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wider text-gray-500">
                                <tr>
                                  <th className="px-4 py-2.5">Column</th>
                                  <th className="px-4 py-2.5">Type</th>
                                  <th className="px-4 py-2.5">Constraints</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100">
                                {table.columns.map((col) => (
                                  <tr
                                    key={col.name}
                                    className="hover:bg-gray-50/80"
                                  >
                                    <td className="px-4 py-2.5 font-mono text-sm font-medium text-gray-900">
                                      {col.name}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                                        {col.type || 'ANY'}
                                      </span>
                                    </td>
                                    <td className="px-4 py-2.5">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {col.pk && (
                                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
                                            <Key className="h-3 w-3" />
                                            PK
                                          </span>
                                        )}
                                        {col.notnull && (
                                          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-600/20">
                                            NOT NULL
                                          </span>
                                        )}
                                        {!col.pk && !col.notnull && (
                                          <span className="text-xs text-gray-400">
                                            Nullable
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {/* Foreign Keys Section */}
                          {table.foreign_keys.length > 0 && (
                            <div className="rounded-lg border border-gray-200 bg-white p-4">
                              <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500">
                                <Link2 className="h-3.5 w-3.5" />
                                <span>Foreign Key Relationships</span>
                              </h4>
                              <div className="mt-2.5 flex flex-wrap gap-2.5">
                                {table.foreign_keys.map((fk, idx) => (
                                  <div
                                    key={`${fk.from_column}-${fk.to_table}-${idx}`}
                                    className="inline-flex items-center gap-2 rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-1.5 font-mono text-xs text-gray-800"
                                  >
                                    <span className="font-semibold text-indigo-700">
                                      {table.name}.{fk.from_column}
                                    </span>
                                    <ArrowRight className="h-3.5 w-3.5 text-indigo-500" />
                                    <span className="font-semibold text-emerald-700">
                                      {fk.to_table}.{fk.to_column}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
