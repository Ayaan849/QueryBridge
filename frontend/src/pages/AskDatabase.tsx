import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  Download,
  HelpCircle,
  Info,
  Sparkles,
  TableProperties,
} from 'lucide-react';
import DataTable from '@/components/DataTable';
import LoadingSpinner from '@/components/LoadingSpinner';
import SQLDisplay from '@/components/SQLDisplay';
import {
  executeSQL,
  generateSQL,
  getExamples,
  getHealth,
} from '@/services/api';
import type {
  ExecuteResponse,
  GenerateResponse,
  HealthResponse,
} from '@/types';
import { exportRowsToCsv, validateReadOnlySQL } from '@/utils/sql';

export default function AskDatabase() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuestion = searchParams.get('question') ?? '';

  const [question, setQuestion] = useState(initialQuestion);
  const [strategy, setStrategy] = useState<'enhanced' | 'baseline'>('enhanced');
  const [examples, setExamples] = useState<string[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GenerateResponse | null>(null);
  const [editableSql, setEditableSql] = useState('');

  const [isExecuting, setIsExecuting] = useState(false);
  const [executeError, setExecuteError] = useState<string | null>(null);
  const [result, setResult] = useState<ExecuteResponse | null>(null);

  useEffect(() => {
    const paramQuestion = searchParams.get('question');
    if (paramQuestion !== null && paramQuestion !== question) {
      setQuestion(paramQuestion);
    }
    // Only react to external URL parameter changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getExamples(), getHealth()]).then(
      ([examplesRes, healthRes]) => {
        if (!active) return;
        if (examplesRes.status === 'fulfilled') {
          setExamples(examplesRes.value);
        }
        if (healthRes.status === 'fulfilled') {
          setHealth(healthRes.value);
        }
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const sqlValidation = useMemo(
    () => validateReadOnlySQL(editableSql),
    [editableSql]
  );

  const handleSelectExample = (example: string) => {
    setQuestion(example);
    setSearchParams({ question: example }, { replace: true });
    setGenerateError(null);
  };

  const handleGenerate = async () => {
    const trimmed = question.trim();
    if (!trimmed || isGenerating) return;

    setIsGenerating(true);
    setGenerateError(null);
    setExecuteError(null);
    setResult(null);

    try {
      const response = await generateSQL({
        question: trimmed,
        strategy,
      });
      setGenerated(response);
      setEditableSql(response.sql ?? '');
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : 'Failed to generate SQL query.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExecute = async () => {
    if (!editableSql.trim() || !sqlValidation.valid || isExecuting) return;

    setIsExecuting(true);
    setExecuteError(null);

    try {
      const execResponse = await executeSQL({ sql: editableSql });
      setResult(execResponse);
      if (execResponse.error) {
        setExecuteError(execResponse.error);
      }
    } catch (err) {
      setResult(null);
      setExecuteError(
        err instanceof Error ? err.message : 'Failed to execute SQL query.'
      );
    } finally {
      setIsExecuting(false);
    }
  };

  const handleClear = () => {
    setGenerated(null);
    setEditableSql('');
    setResult(null);
    setGenerateError(null);
    setExecuteError(null);
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleGenerate();
    }
  };

  const handleExportCsv = () => {
    if (!result || result.columns.length === 0) return;
    exportRowsToCsv(result.columns, result.rows, 'querybridge-results.csv');
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Ask Database
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Enter a natural language question to generate, inspect, and execute
            safe read-only SQL queries.
          </p>
        </div>
        {health?.demo_mode && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" />
            Demo Mode
          </span>
        )}
      </div>

      {/* Input Section */}
      <section className="relative rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        {isGenerating && (
          <LoadingSpinner
            overlay
            message="Generating SQL with QueryBridge..."
            size="lg"
          />
        )}

        <div className="space-y-4">
          <div>
            <label
              htmlFor="nl-question"
              className="block text-sm font-medium text-gray-700"
            >
              Your Question
            </label>
            <textarea
              id="nl-question"
              rows={4}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              placeholder="Ask a question about your database..."
              className="mt-2 w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm text-gray-900 placeholder-gray-400 shadow-sm transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <p className="mt-1 text-xs text-gray-400">
              Tip: Press <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]">Ctrl</kbd> +{' '}
              <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]">Enter</kbd> to generate SQL
            </p>
          </div>

          {/* Suggested Example Pills */}
          {examples.length > 0 && (
            <div className="space-y-2">
              <span className="block text-xs font-medium uppercase tracking-wider text-gray-500">
                Suggested Questions
              </span>
              <div className="flex flex-wrap gap-2">
                {examples.map((example, idx) => (
                  <button
                    key={`${idx}-${example}`}
                    type="button"
                    onClick={() => handleSelectExample(example)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      question.trim() === example
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                        : 'border-gray-200 bg-gray-50 text-gray-700 hover:border-indigo-200 hover:bg-indigo-50/60 hover:text-indigo-700'
                    }`}
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Strategy Selector & Generate Button */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-gray-100 pt-4">
            <div className="flex items-center gap-3">
              <label
                htmlFor="prompt-strategy"
                className="text-sm font-medium text-gray-700"
              >
                Prompt Strategy
              </label>
              <select
                id="prompt-strategy"
                value={strategy}
                onChange={(e) =>
                  setStrategy(e.target.value as 'enhanced' | 'baseline')
                }
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="enhanced">Enhanced (Recommended)</option>
                <option value="baseline">Baseline</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={!question.trim() || isGenerating}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              <span>{isGenerating ? 'Generating...' : 'Generate SQL'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Generation Error */}
      {generateError && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">SQL Generation Failed</p>
            <p className="mt-0.5">{generateError}</p>
          </div>
        </div>
      )}

      {/* Generated SQL & Explanation Sections */}
      {generated && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Generated SQL Card */}
          <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm lg:col-span-2">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-semibold text-gray-900">
                  Generated SQL
                </h2>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium capitalize text-indigo-700">
                  {generated.strategy}
                </span>
              </div>
              {generated.demo_mode && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                  <AlertTriangle className="h-3 w-3" />
                  Demo Response
                </span>
              )}
            </div>

            <SQLDisplay
              sql={editableSql}
              editable
              onEdit={setEditableSql}
              onRun={() => void handleExecute()}
              onClear={handleClear}
              validationStatus={sqlValidation.valid ? 'valid' : 'invalid'}
              validationMessage={sqlValidation.reason}
              isRunning={isExecuting}
            />
          </section>

          {/* Explanation Card */}
          <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
              <Info className="h-5 w-5 text-indigo-600" />
              <h2 className="text-lg font-semibold text-gray-900">
                Explanation
              </h2>
            </div>

            {generated.needs_clarification && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
                <div className="flex items-start gap-2">
                  <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-semibold">Clarification Needed</p>
                    <p className="mt-1 text-amber-800">
                      {generated.clarification_question ||
                        'Your question may be ambiguous. Consider refining the question for more precise results.'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div>
              <p className="text-sm leading-relaxed text-gray-700">
                {generated.explanation ||
                  'No explanation was provided for this query.'}
              </p>
            </div>

            {/* Tables Used */}
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500">
                <Database className="h-3.5 w-3.5" />
                <span>Tables Used</span>
              </h3>
              {generated.tables_used && generated.tables_used.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {generated.tables_used.map((table) => (
                    <span
                      key={table}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200"
                    >
                      <TableProperties className="h-3 w-3 text-slate-500" />
                      {table}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-gray-400">None specified</p>
              )}
            </div>

            {/* Assumptions */}
            {generated.assumptions && generated.assumptions.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Assumptions
                </h3>
                <ul className="mt-2 space-y-1.5 text-sm text-gray-600">
                  {generated.assumptions.map((assumption, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span className="text-xs leading-relaxed">
                        {assumption}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Execution Results Section */}
      {(isExecuting || result || executeError) && (
        <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold text-gray-900">
                Query Results
              </h2>
              {result && !executeError && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                    {result.row_count} row{result.row_count === 1 ? '' : 's'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 font-medium text-gray-700 tabular-nums">
                    <Clock className="h-3 w-3 text-gray-500" />
                    {result.execution_time_ms.toFixed(1)} ms
                  </span>
                  {result.truncated && (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
                      Results truncated to limit
                    </span>
                  )}
                </div>
              )}
            </div>

            {result && !executeError && result.columns.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50"
              >
                <Download className="h-4 w-4 text-gray-500" />
                <span>Export CSV</span>
              </button>
            )}
          </div>

          {isExecuting ? (
            <LoadingSpinner message="Executing query against SQLite..." />
          ) : executeError ? (
            <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div>
                <p className="font-semibold">Query Execution Error</p>
                <p className="mt-1 font-mono text-xs">{executeError}</p>
              </div>
            </div>
          ) : result ? (
            <DataTable columns={result.columns} rows={result.rows} />
          ) : null}
        </section>
      )}
    </div>
  );
}
