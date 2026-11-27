import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Clock,
  Database,
  FileQuestion,
  History,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Target,
  Terminal,
} from 'lucide-react';
import LoadingSpinner from '@/components/LoadingSpinner';
import StatsCard from '@/components/StatsCard';
import { getDashboardStats, getExamples, getHealth } from '@/services/api';
import type { DashboardStats, HealthResponse } from '@/types';
import { normalizeAccuracyPct } from '@/utils/sql';

function extractRecentQueryText(item: unknown): {
  question: string;
  sql?: string;
  timestamp?: string;
  status?: string;
} {
  if (typeof item === 'string') {
    return { question: item };
  }
  if (typeof item === 'object' && item !== null) {
    const record = item as Record<string, unknown>;
    return {
      question:
        typeof record.question === 'string'
          ? record.question
          : typeof record.query === 'string'
            ? record.query
            : 'Query',
      sql: typeof record.sql === 'string' ? record.sql : undefined,
      timestamp:
        typeof record.timestamp === 'string' ? record.timestamp : undefined,
      status: typeof record.status === 'string' ? record.status : undefined,
    };
  }
  return { question: String(item) };
}

export default function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [examples, setExamples] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);

    const [statsRes, healthRes, examplesRes] = await Promise.allSettled([
      getDashboardStats(),
      getHealth(),
      getExamples(),
    ]);

    if (statsRes.status === 'fulfilled') {
      setStats(statsRes.value);
    } else {
      setError(
        statsRes.reason instanceof Error
          ? statsRes.reason.message
          : 'Failed to load dashboard statistics.'
      );
    }

    if (healthRes.status === 'fulfilled') {
      setHealth(healthRes.value);
    }

    if (examplesRes.status === 'fulfilled') {
      setExamples(examplesRes.value);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return <LoadingSpinner message="Loading QueryBridge dashboard..." size="lg" />;
  }

  const accuracyDisplay =
    stats?.latest_accuracy !== null && stats?.latest_accuracy !== undefined
      ? `${normalizeAccuracyPct(stats.latest_accuracy)}%`
      : 'N/A';

  return (
    <div className="space-y-6">
      {/* Demo Mode Banner */}
      {health?.demo_mode && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-amber-900 shadow-sm">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
            aria-hidden="true"
          />
          <div className="text-sm">
            <p className="font-semibold">Demo Mode Active</p>
            <p className="mt-0.5 text-amber-800">
              No OpenAI API key is configured. QueryBridge is running with
              built-in demo responses so you can explore the SQL workflow,
              schema, and prompt inspector. Set{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
                OPENAI_API_KEY
              </code>{' '}
              in your backend <code className="font-mono text-xs">.env</code> for
              live AI generation.
            </p>
          </div>
        </div>
      )}

      {/* API Error Alert */}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-red-800">
          <div className="flex items-center gap-2.5 text-sm">
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-red-700 shadow-sm ring-1 ring-red-200 transition hover:bg-red-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 px-6 py-8 text-white shadow-md sm:px-8 sm:py-10">
        <div className="relative z-10 max-w-2xl space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-indigo-100 backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI-Powered Natural Language to SQL</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Welcome to QueryBridge
          </h1>
          <p className="text-sm leading-relaxed text-indigo-100 sm:text-base">
            Translate plain-English business questions into safe, executable
            SQLite queries. Inspect database relationships, compare prompt
            engineering strategies, and evaluate query accuracy against curated
            benchmarks.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/ask"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-50"
            >
              <MessageSquare className="h-4 w-4" />
              <span>Ask a Question</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/schema"
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/20"
            >
              <Database className="h-4 w-4" />
              <span>Explore Schema</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Stats Grid */}
      <section aria-label="Key metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatsCard
            title="Tables"
            value={stats?.total_tables ?? 0}
            icon={Database}
            color="indigo"
            subtitle={health?.database ? `DB: ${health.database}` : undefined}
          />
          <StatsCard
            title="Benchmark Questions"
            value={stats?.total_benchmark_questions ?? 0}
            icon={FileQuestion}
            color="sky"
            subtitle="Evaluation test suite"
          />
          <StatsCard
            title="Queries Executed"
            value={stats?.queries_executed ?? 0}
            icon={Terminal}
            color="emerald"
            subtitle="Read-only SQLite runs"
          />
          <StatsCard
            title="Accuracy"
            value={accuracyDisplay}
            icon={Target}
            color="purple"
            subtitle="Latest benchmark run"
          />
        </div>
      </section>

      {/* Quick Start & Recent Queries Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Quick Start Section */}
        <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between gap-4 border-b border-gray-100 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">
                Quick Start
              </h2>
              <p className="text-sm text-gray-500">
                Click an example question to jump straight into the SQL
                generator.
              </p>
            </div>
            <Link
              to="/ask"
              className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
            >
              Custom query &rarr;
            </Link>
          </div>

          {examples.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-500">
              No example questions loaded from the backend yet.{' '}
              <Link
                to="/ask"
                className="font-medium text-indigo-600 hover:underline"
              >
                Ask your own question
              </Link>
              .
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {examples.map((example, idx) => (
                <Link
                  key={`${idx}-${example}`}
                  to={`/ask?question=${encodeURIComponent(example)}`}
                  className="group flex items-start justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50/60 p-4 transition hover:border-indigo-300 hover:bg-indigo-50/50 hover:shadow-sm"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-indigo-100 text-xs font-semibold text-indigo-700">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-medium text-gray-800 group-hover:text-indigo-900">
                      {example}
                    </span>
                  </div>
                  <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600" />
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Recent Queries Section */}
        <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-100 pb-4">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-gray-500" />
              <h2 className="text-lg font-semibold text-gray-900">
                Recent Queries
              </h2>
            </div>
            <Link
              to="/evaluation"
              className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-indigo-600"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Benchmarks
            </Link>
          </div>

          {!stats || stats.recent_queries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 text-gray-400">
                <Clock className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-gray-700">
                No queries yet
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Run a natural language query to see your recent history here.
              </p>
              <Link
                to="/ask"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-700"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Run First Query
              </Link>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-gray-100">
              {stats.recent_queries.map((item, idx) => {
                const parsed = extractRecentQueryText(item);
                return (
                  <li key={idx} className="py-3 first:pt-0 last:pb-0">
                    <Link
                      to={`/ask?question=${encodeURIComponent(parsed.question)}`}
                      className="block rounded-lg p-2 -mx-2 transition hover:bg-gray-50"
                    >
                      <p className="text-sm font-medium text-gray-800 line-clamp-2">
                        {parsed.question}
                      </p>
                      {parsed.sql && (
                        <p className="mt-1 truncate font-mono text-xs text-gray-500">
                          {parsed.sql}
                        </p>
                      )}
                      {(parsed.timestamp || parsed.status) && (
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-gray-400">
                          {parsed.timestamp && <span>{parsed.timestamp}</span>}
                          {parsed.status && (
                            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-600">
                              {parsed.status}
                            </span>
                          )}
                        </div>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
