import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Layers,
  Sparkles,
  Wrench,
} from 'lucide-react';
import LoadingSpinner from '@/components/LoadingSpinner';
import { getPromptPreview } from '@/services/api';
import type { PromptSection } from '@/types';

const SECTION_EXPLANATIONS: Array<{ match: string; explanation: string }> = [
  {
    match: 'system',
    explanation:
      'Sets the model persona, SQLite dialect focus, and safety boundaries so the assistant generates only read-only analytical queries.',
  },
  {
    match: 'schema',
    explanation:
      'Provides exact table names, column types, primary/foreign key links, and business definitions to eliminate hallucinated identifiers.',
  },
  {
    match: 'business',
    explanation:
      'Defines key domain formulas and rules (e.g., completed-order revenue and historical unit_price usage) so metrics match business expectations.',
  },
  {
    match: 'few-shot',
    explanation:
      'Demonstrates verified natural-language-to-SQL pairs covering joins, aggregations, date buckets, and NULL filtering.',
  },
  {
    match: 'few_shot',
    explanation:
      'Demonstrates verified natural-language-to-SQL pairs covering joins, aggregations, date buckets, and NULL filtering.',
  },
  {
    match: 'rule',
    explanation:
      'Enforces strict SQLite syntax, deterministic sorting, revenue calculation formulas, and completed-order filtering rules.',
  },
  {
    match: 'safety',
    explanation:
      'Restricts SQL generation strictly to single read-only SELECT queries and blocks any mutating or administrative commands.',
  },
  {
    match: 'question',
    explanation:
      'The live user question injected into the prompt template. Edit this below or in the top input to inspect how the final prompt adapts.',
  },
  {
    match: 'output',
    explanation:
      'Specifies the structured JSON response contract (sql, explanation, tables_used, assumptions, clarification flags) for reliable UI parsing.',
  },
];

function getSectionExplanation(title: string): string {
  const lower = title.toLowerCase();
  const found = SECTION_EXPLANATIONS.find((item) => lower.includes(item.match));
  return (
    found?.explanation ??
    'Prompt segment assembled by QueryBridge for the selected generation strategy.'
  );
}

function isUserQuestionSection(title: string): boolean {
  const lower = title.toLowerCase();
  return lower.includes('user question') || lower === 'question';
}

export default function PromptEngineering() {
  const [strategy, setStrategy] = useState<'enhanced' | 'baseline'>('enhanced');
  const [question, setQuestion] = useState(
    'What is the total revenue by region for completed orders?'
  );
  const [sections, setSections] = useState<PromptSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedPanels, setExpandedPanels] = useState<Record<number, boolean>>(
    {}
  );

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const preview = await getPromptPreview(strategy, question);
        if (!active) return;
        setSections(preview);
        setExpandedPanels((prev) => {
          const next: Record<number, boolean> = {};
          preview.forEach((_, idx) => {
            next[idx] = prev[idx] ?? true;
          });
          return next;
        });
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load prompt preview.'
        );
      } finally {
        if (active) setLoading(false);
      }
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [strategy, question]);

  const togglePanel = (idx: number) => {
    setExpandedPanels((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const setAllPanels = (open: boolean) => {
    const next: Record<number, boolean> = {};
    sections.forEach((_, idx) => {
      next[idx] = open;
    });
    setExpandedPanels(next);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">
          Prompt Engineering Inspector
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Inspect the exact prompt sections sent to the LLM and compare how the
          Enhanced and Baseline strategies construct SQL context.
        </p>
      </div>

      {/* Strategy Comparison Explanation */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div
          className={`rounded-xl border p-5 shadow-sm transition ${
            strategy === 'enhanced'
              ? 'border-indigo-300 bg-indigo-50/50'
              : 'border-gray-200 bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-gray-900">
                Enhanced Strategy (Recommended)
              </h2>
            </div>
            {strategy === 'enhanced' && (
              <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Active
              </span>
            )}
          </div>
          <ul className="mt-3 space-y-1.5 text-xs text-gray-600">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              Annotated database schema with foreign keys &amp; business rules
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              Curated few-shot NL-to-SQL examples for joins &amp; date queries
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              Strict SQLite generation rules &amp; structured JSON output format
            </li>
          </ul>
        </div>

        <div
          className={`rounded-xl border p-5 shadow-sm transition ${
            strategy === 'baseline'
              ? 'border-indigo-300 bg-indigo-50/50'
              : 'border-gray-200 bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wrench className="h-5 w-5 text-slate-600" />
              <h2 className="text-base font-semibold text-gray-900">
                Baseline Strategy
              </h2>
            </div>
            {strategy === 'baseline' && (
              <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Active
              </span>
            )}
          </div>
          <ul className="mt-3 space-y-1.5 text-xs text-gray-600">
            <li className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              Zero-shot prompt without curated few-shot examples
            </li>
            <li className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              Minimal table definitions without business metric guidance
            </li>
            <li className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              Useful as a benchmark control to measure prompt engineering gains
            </li>
          </ul>
        </div>
      </section>

      {/* Controls */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="pe-strategy"
              className="block text-sm font-medium text-gray-700"
            >
              Prompt Strategy
            </label>
            <select
              id="pe-strategy"
              value={strategy}
              onChange={(e) =>
                setStrategy(e.target.value as 'enhanced' | 'baseline')
              }
              className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="enhanced">Enhanced (Recommended)</option>
              <option value="baseline">Baseline</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="pe-question"
              className="block text-sm font-medium text-gray-700"
            >
              Sample User Question
            </label>
            <input
              id="pe-question"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Enter a question to preview in the assembled prompt..."
              className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm text-gray-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>
      </section>

      {/* Error */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Sections Accordion */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-gray-900">
            Prompt Anatomy ({sections.length} Section
            {sections.length === 1 ? '' : 's'})
          </h2>
          {sections.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAllPanels(true)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm transition hover:bg-gray-50"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={() => setAllPanels(false)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm transition hover:bg-gray-50"
              >
                Collapse All
              </button>
            </div>
          )}
        </div>

        {loading && sections.length === 0 ? (
          <LoadingSpinner message="Building prompt preview..." />
        ) : sections.length === 0 && !error ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-white py-10 text-center text-sm text-gray-500">
            No prompt sections returned for this strategy.
          </div>
        ) : (
          <div className="space-y-3">
            {sections.map((section, idx) => {
              const isOpen = !!expandedPanels[idx];
              const editableQuestion = isUserQuestionSection(section.title);
              const displayContent = editableQuestion
                ? section.content || question
                : section.content;

              return (
                <div
                  key={`${idx}-${section.title}`}
                  className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => togglePanel(idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition hover:bg-gray-50"
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-indigo-100 text-xs font-bold text-indigo-700">
                        {idx + 1}
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-gray-900">
                          {section.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-gray-500">
                          {getSectionExplanation(section.title)}
                        </p>
                      </div>
                    </div>
                    <span className="mt-1 shrink-0 text-gray-400">
                      {isOpen ? (
                        <ChevronDown className="h-5 w-5" />
                      ) : (
                        <ChevronRight className="h-5 w-5" />
                      )}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="border-t border-gray-100 bg-gray-50/50 p-4 space-y-3">
                      {editableQuestion && (
                        <div>
                          <label
                            htmlFor={`section-question-${idx}`}
                            className="mb-1.5 block text-xs font-medium text-gray-700"
                          >
                            Edit User Question Directly
                          </label>
                          <textarea
                            id={`section-question-${idx}`}
                            rows={2}
                            value={question}
                            onChange={(e) => setQuestion(e.target.value)}
                            placeholder="Type your user question here..."
                            className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                          />
                        </div>
                      )}

                      <pre className="max-h-96 overflow-auto rounded-lg bg-gray-800 p-4 font-mono text-xs leading-relaxed text-gray-100 whitespace-pre-wrap">
                        {displayContent || '(Empty section for this strategy)'}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
