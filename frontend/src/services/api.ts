import type {
  BenchmarkDetail,
  DashboardStats,
  EvaluationResult,
  ExecuteRequest,
  ExecuteResponse,
  GenerateRequest,
  GenerateResponse,
  HealthResponse,
  PromptSection,
  SchemaInfo,
} from '@/types';

const API_BASE = '/api';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(message: string, status: number, detail?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail ?? message;
  }
}

const SECTION_TITLE_MAP: Record<string, string> = {
  system_message: 'System Instructions',
  system_instructions: 'System Instructions',
  database_schema: 'Database Schema Context',
  schema_context: 'Database Schema Context',
  business_definitions: 'Business Definitions',
  few_shot_examples: 'Few-shot Examples',
  sql_generation_rules: 'SQL Generation Rules',
  safety_rules: 'SQL Generation Rules',
  user_question: 'User Question',
  required_output_format: 'Expected Output Format',
  output_format: 'Expected Output Format',
};

function humanizeSectionKey(key: string): string {
  if (SECTION_TITLE_MAP[key]) {
    return SECTION_TITLE_MAP[key];
  }
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function normalizeEvaluationResult(raw: unknown): EvaluationResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawDetails = Array.isArray(obj.details) ? obj.details : [];

  const details: BenchmarkDetail[] = rawDetails.map((item) => {
    const d = (item ?? {}) as Record<string, unknown>;
    return {
      id: String(d.id ?? ''),
      question: String(d.question ?? ''),
      difficulty: String(d.difficulty ?? ''),
      category: String(d.category ?? ''),
      reference_sql: String(d.reference_sql ?? ''),
      generated_sql:
        typeof d.generated_sql === 'string' && d.generated_sql.length > 0
          ? d.generated_sql
          : null,
      execution_success: Boolean(
        d.execution_success !== undefined ? d.execution_success : d.executed
      ),
      result_match: Boolean(
        d.result_match !== undefined ? d.result_match : d.correct
      ),
      error: typeof d.error === 'string' ? d.error : null,
      latency_ms: Number(d.latency_ms ?? 0),
    };
  });

  return {
    total: Number(obj.total ?? details.length),
    executed_count: Number(obj.executed_count ?? 0),
    correct_count: Number(obj.correct_count ?? 0),
    accuracy: Number(obj.accuracy ?? 0),
    invalid_sql_count: Number(obj.invalid_sql_count ?? 0),
    failed_count: Number(obj.failed_count ?? 0),
    avg_latency_ms: Number(obj.avg_latency_ms ?? 0),
    accuracy_by_difficulty: (obj.accuracy_by_difficulty ??
      {}) as Record<string, number>,
    accuracy_by_category: (obj.accuracy_by_category ??
      {}) as Record<string, number>,
    details,
    strategy: String(obj.strategy ?? 'enhanced'),
    timestamp: String(obj.timestamp ?? ''),
  };
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) {
      return response.statusText || `HTTP ${response.status}`;
    }
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (typeof parsed.detail === 'string') return parsed.detail;
      if (typeof parsed.message === 'string') return parsed.message;
      if (typeof parsed.error === 'string') return parsed.error;
      if (Array.isArray(parsed.detail)) {
        return parsed.detail
          .map((item) =>
            typeof item === 'object' && item !== null && 'msg' in item
              ? String((item as { msg: unknown }).msg)
              : JSON.stringify(item)
          )
          .join('; ');
      }
    } catch {
      return text;
    }
    return text;
  } catch {
    return response.statusText || `HTTP ${response.status}`;
  }
}

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${API_BASE}${path}`;
  let response: Response;

  try {
    response = await fetch(url, {
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers ?? {}),
      },
      ...options,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Network error connecting to backend';
    throw new ApiError(
      `Unable to reach QueryBridge API (${message}). Ensure the backend server is running.`,
      0,
      message
    );
  }

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new ApiError(detail, response.status, detail);
  }

  if (response.status === 204) {
    return null as T;
  }

  const text = await response.text();
  if (!text) {
    return null as T;
  }

  return JSON.parse(text) as T;
}

async function requestWithFallback<T>(
  paths: string[],
  options?: RequestInit
): Promise<T> {
  let lastError: unknown;
  for (const path of paths) {
    try {
      return await requestJson<T>(path, options);
    } catch (err) {
      lastError = err;
      if (err instanceof ApiError && err.status === 404) {
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export async function getHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/health');
}

export async function getSchema(): Promise<SchemaInfo> {
  return requestJson<SchemaInfo>('/schema');
}

export async function getExamples(): Promise<string[]> {
  const data = await requestJson<string[] | { examples?: string[] }>('/examples');
  if (Array.isArray(data)) {
    return data;
  }
  return Array.isArray(data?.examples) ? data.examples : [];
}

export async function generateSQL(req: GenerateRequest): Promise<GenerateResponse> {
  return requestJson<GenerateResponse>('/generate', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export async function executeSQL(req: ExecuteRequest): Promise<ExecuteResponse> {
  return requestJson<ExecuteResponse>('/execute', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export async function runEvaluation(strategy: string): Promise<EvaluationResult> {
  const raw = await requestWithFallback<unknown>(
    ['/evaluate', '/evaluation/run'],
    {
      method: 'POST',
      body: JSON.stringify({ strategy }),
    }
  );
  const normalized = normalizeEvaluationResult(raw);
  if (!normalized) {
    throw new ApiError('Empty evaluation response received from server.', 500);
  }
  return normalized;
}

export async function getEvaluationResults(): Promise<EvaluationResult | null> {
  try {
    const raw = await requestWithFallback<unknown>([
      '/evaluate/results',
      '/evaluation/results',
    ]);
    return normalizeEvaluationResult(raw);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function getPromptPreview(
  strategy: string,
  question?: string
): Promise<PromptSection[]> {
  const params = new URLSearchParams({ strategy });
  if (question && question.trim()) {
    params.set('question', question.trim());
  }
  const query = params.toString();
  const data = await requestWithFallback<
    PromptSection[] | { sections?: PromptSection[] } | Record<string, string>
  >([`/prompts/preview?${query}`, `/prompt-preview?${query}`]);

  if (Array.isArray(data)) {
    return data;
  }
  if (data && typeof data === 'object') {
    if ('sections' in data && Array.isArray(data.sections)) {
      return data.sections as PromptSection[];
    }
    return Object.entries(data).map(([key, value]) => ({
      title: humanizeSectionKey(key),
      content: typeof value === 'string' ? value : JSON.stringify(value, null, 2),
    }));
  }
  return [];
}

export async function getDashboardStats(): Promise<DashboardStats> {
  return requestWithFallback<DashboardStats>(['/dashboard/stats', '/stats']);
}
