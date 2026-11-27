import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileWarning,
  History,
  ListChecks,
  Play,
  Target,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import LoadingSpinner from '@/components/LoadingSpinner';
import StatsCard from '@/components/StatsCard';
import {
  getEvaluationResults,
  getHealth,
  runEvaluation,
} from '@/services/api';
import type { EvaluationResult } from '@/types';
import { normalizeAccuracyPct } from '@/utils/sql';

const DIFFICULTY_ORDER = ['easy', 'medium', 'hard'];

const DIFFICULTY_COLORS: Record<string, string> = {
  easy: '#10b981',
  medium: '#f59e0b',
  hard: '#ef4444',
};

function formatLabel(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getDifficultyBadgeClass(difficulty: string): string {
  switch (difficulty.toLowerCase()) {
    case 'easy':
      return 'bg-emerald-50 text-emerald-700 ring-emerald-600/20';
    case 'medium':
      return 'bg-amber-50 text-amber-800 ring-amber-600/20';
    case 'hard':
      return 'bg-red-50 text-red-700 ring-red-600/20';
    default:
      return 'bg-gray-100 text-gray-700 ring-gray-500/20';
  }
}

export default function Evaluation() {
  const [strategy, setStrategy] = useState<'enhanced' | 'baseline'>('enhanced');
  const [loading, setLoading] = useState(false);
  const [loadingPrevious, setLoadingPrevious] = useState(false);
  const [results, setResults] = useState<EvaluationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    getHealth()
      .then((res) => {
        if (active) setDemoMode(res.demo_mode);
      })
      .catch(() => {
        // Ignore health check errors here; evaluation calls surface errors directly
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRunEvaluation = async () => {
    setLoading(true);
    setError(null);
    setInfoMessage(null);

    try {
      const data = await runEvaluation(strategy);
      setResults(data);
      setExpandedRows(new Set());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to run benchmark evaluation.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLoadPrevious = async () => {
    setLoadingPrevious(true);
    setError(null);
    setInfoMessage(null);

    try {
      const previous = await getEvaluationResults();
      if (!previous) {
        setInfoMessage(
          'No saved evaluation results were found. Run an evaluation first.'
        );
      } else {
        setResults(previous);
        setExpandedRows(new Set());
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load previous evaluation results.'
      );
    } finally {
      setLoadingPrevious(false);
    }
  };

  const toggleRow = (id: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const difficultyData = useMemo(() => {
    if (!results) return [];
    const entries = Object.entries(results.accuracy_by_difficulty);
    entries.sort(([a], [b]) => {
      const idxA = DIFFICULTY_ORDER.indexOf(a.toLowerCase());
      const idxB = DIFFICULTY_ORDER.indexOf(b.toLowerCase());
      if (idxA === -1 && idxB === -1) return a.localeCompare(b);
      if (idxA === -1) return 1;
      if (idxB === -1) return -1;
      return idxA - idxB;
    });
    return entries.map(([key, value]) => ({
      name: formatLabel(key),
      rawKey: key.toLowerCase(),
      accuracy: normalizeAccuracyPct(value),
    }));
  }, [results]);

  const categoryData = useMemo(() => {
    if (!results) return [];
    return Object.entries(results.accuracy_by_category).map(([key, value]) => ({
      name: formatLabel(key),
      accuracy: normalizeAccuracyPct(value),
    }));
  }, [results]);

  const overallAccuracyPct = useMemo(() => {
    if (!results) return 0;
    if (results.total > 0 && typeof results.correct_count === 'number') {
      return Number(((results.correct_count / results.total) * 100).toFixed(1));
    }
    return normalizeAccuracyPct(results.accuracy);
  }, [results]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">
          Benchmark Evaluation
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Run the automated NL-to-SQL benchmark suite to measure execution
          success, SQL validity, and result accuracy against reference queries.
        </p>
      </div>

      {/* Demo Mode Warning */}
      {demoMode && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-900 shadow-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">
              Demo Mode Warning: API Key Required for Meaningful Benchmarks
            </p>
            <p className="mt-0.5 text-amber-800">
              Without an OpenAI API key configured, benchmark evaluation uses
              demo fallback responses rather than real LLM inference.
            </p>
          </div>
        </div>
      )}

      {/* Controls Card */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="eval-strategy"
              className="text-sm font-medium text-gray-700"
            >
              Strategy
            </label>
            <select
              id="eval-strategy"
              value={strategy}
              disabled={loading}
              onChange={(e) =>
                setStrategy(e.target.value as 'enhanced' | 'baseline')
              }
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
            >
              <option value="enhanced">Enhanced (Recommended)</option>
              <option value="baseline">Baseline</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleLoadPrevious()}
              disabled={loading || loadingPrevious}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <History className="h-4 w-4 text-gray-500" />
              <span>
                {loadingPrevious ? 'Loading...' : 'Load Previous Results'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleRunEvaluation()}
              disabled={loading || loadingPrevious}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{loading ? 'Running Evaluation...' : 'Run Evaluation'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Error & Info Messages */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {infoMessage && (
        <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3.5 text-sm text-sky-900">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
          <span>{infoMessage}</span>
        </div>
      )}

      {/* Running Progress */}
      {loading && (
        <div className="rounded-xl border border-indigo-200 bg-white p-8 shadow-sm">
          <LoadingSpinner
            size="lg"
            message={`Evaluating benchmark questions with the ${strategy} prompt strategy. This may take a moment...`}
          />
        </div>
      )}

      {/* Empty State */}
      {!loading && !results && (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <BarChart3 className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-gray-900">
            No Evaluation Results Loaded
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-gray-500">
            Select a prompt strategy and click{' '}
            <span className="font-medium text-gray-700">Run Evaluation</span> to
            benchmark SQL accuracy across easy, medium, and hard queries, or
            load your previous results.
          </p>
        </div>
      )}

      {/* Results Dashboard */}
      {!loading && results && (
        <div className="space-y-6">
          {/* Run Metadata */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-4 py-2.5 text-xs text-gray-600 shadow-sm ring-1 ring-gray-200">
            <div>
              Strategy:{' '}
              <span className="font-semibold capitalize text-indigo-700">
                {results.strategy}
              </span>
            </div>
            <div>
              Completed:{' '}
              <span className="font-medium text-gray-800">
                {results.timestamp
                  ? new Date(results.timestamp).toLocaleString()
                  : 'Just now'}
              </span>
            </div>
          </div>

          {/* Summary Cards (6 metrics) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <StatsCard
              title="Total Questions"
              value={results.total}
              icon={ListChecks}
              color="indigo"
            />
            <StatsCard
              title="Accuracy %"
              value={`${overallAccuracyPct}%`}
              icon={Target}
              color="emerald"
              subtitle={`${results.correct_count} / ${results.total} matched`}
            />
            <StatsCard
              title="Executed"
              value={results.executed_count}
              icon={CheckCircle2}
              color="sky"
            />
            <StatsCard
              title="Invalid SQL"
              value={results.invalid_sql_count}
              icon={FileWarning}
              color="amber"
            />
            <StatsCard
              title="Failed"
              value={results.failed_count}
              icon={XCircle}
              color="rose"
            />
            <StatsCard
              title="Avg Latency"
              value={`${results.avg_latency_ms.toFixed(0)} ms`}
              icon={Clock}
              color="purple"
            />
          </div>

          {/* Charts Section */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Accuracy by Difficulty */}
            <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-gray-900">
                Accuracy by Difficulty
              </h2>
              <p className="mt-0.5 text-xs text-gray-500">
                Percentage of queries matching reference execution results
              </p>
              <div className="mt-4 h-72 w-full">
                {difficultyData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-gray-400">
                    No difficulty breakdown data
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={difficultyData}
                      margin={{ top: 10, right: 16, left: -10, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fontSize: 12 }}
                      />
                      <Tooltip
                        formatter={(value) => [
                          `${Number(value).toFixed(1)}%`,
                          'Accuracy',
                        ]}
                      />
                      <Bar dataKey="accuracy" radius={[6, 6, 0, 0]} maxBarSize={64}>
                        {difficultyData.map((entry) => (
                          <Cell
                            key={entry.rawKey}
                            fill={DIFFICULTY_COLORS[entry.rawKey] ?? '#4f46e5'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>

            {/* Accuracy by Category */}
            <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-gray-900">
                Accuracy by Category
              </h2>
              <p className="mt-0.5 text-xs text-gray-500">
                Performance across SQL operation types
              </p>
              <div className="mt-4 h-72 w-full">
                {categoryData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-gray-400">
                    No category breakdown data
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={categoryData}
                      margin={{ top: 10, right: 16, left: -10, bottom: 25 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 11 }}
                        interval={0}
                        angle={-20}
                        textAnchor="end"
                        height={55}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fontSize: 12 }}
                      />
                      <Tooltip
                        formatter={(value) => [
                          `${Number(value).toFixed(1)}%`,
                          'Accuracy',
                        ]}
                      />
                      <Bar
                        dataKey="accuracy"
                        fill="#4f46e5"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={48}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>
          </div>

          {/* Detailed Results Table */}
          <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-gray-200 px-6 py-4">
              <h2 className="text-base font-semibold text-gray-900">
                Detailed Question Results
              </h2>
              <p className="mt-0.5 text-xs text-gray-500">
                Click any row to inspect the generated SQL, reference SQL, and
                any execution errors.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
                <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wider text-gray-500">
                  <tr>
                    <th className="w-10 px-4 py-3" aria-label="Expand" />
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Question</th>
                    <th className="px-4 py-3">Difficulty</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {results.details.map((detail) => {
                    const isExpanded = expandedRows.has(detail.id);
                    const isMatch = detail.result_match;
                    return (
                      <Fragment key={detail.id}>
                        <tr
                          onClick={() => toggleRow(detail.id)}
                          className={`cursor-pointer transition-colors hover:bg-gray-50 ${
                            isMatch ? 'bg-emerald-50/20' : 'bg-red-50/20'
                          }`}
                        >
                          <td className="px-4 py-3 text-gray-400">
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-gray-700">
                            {detail.id}
                          </td>
                          <td className="px-4 py-3 font-medium text-gray-900">
                            {detail.question}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${getDifficultyBadgeClass(
                                detail.difficulty
                              )}`}
                            >
                              {detail.difficulty}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-600">
                            {formatLabel(detail.category)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {isMatch ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Match
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-inset ring-red-600/20">
                                <XCircle className="h-3.5 w-3.5" />
                                {detail.execution_success ? 'Mismatch' : 'Failed'}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-gray-600 tabular-nums">
                            {detail.latency_ms.toFixed(0)} ms
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-gray-50">
                            <td colSpan={7} className="px-6 py-4">
                              <div className="space-y-4">
                                {detail.error && (
                                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                                    <div>
                                      <span className="font-semibold">
                                        Error:{' '}
                                      </span>
                                      <span className="font-mono">
                                        {detail.error}
                                      </span>
                                    </div>
                                  </div>
                                )}

                                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                  <div>
                                    <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500">
                                      Generated SQL
                                    </h4>
                                    <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3.5 font-mono text-xs leading-relaxed text-green-400">
                                      <code>
                                        {detail.generated_sql ||
                                          '-- No SQL was generated'}
                                      </code>
                                    </pre>
                                  </div>
                                  <div>
                                    <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500">
                                      Reference SQL
                                    </h4>
                                    <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3.5 font-mono text-xs leading-relaxed text-sky-300">
                                      <code>{detail.reference_sql}</code>
                                    </pre>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
