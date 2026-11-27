export interface SchemaColumn {
  name: string;
  type: string;
  pk: boolean;
  notnull: boolean;
}

export interface ForeignKey {
  from_column: string;
  to_table: string;
  to_column: string;
}

export interface SchemaTable {
  name: string;
  columns: SchemaColumn[];
  foreign_keys: ForeignKey[];
}

export interface SchemaInfo {
  tables: SchemaTable[];
  business_definitions: string[];
}

export interface GenerateRequest {
  question: string;
  strategy: string;
}

export interface GenerateResponse {
  sql: string;
  explanation: string;
  tables_used: string[];
  assumptions: string[];
  needs_clarification: boolean;
  clarification_question: string | null;
  demo_mode: boolean;
  strategy: string;
}

export interface ExecuteRequest {
  sql: string;
}

export interface ExecuteResponse {
  columns: string[];
  rows: any[][];
  row_count: number;
  execution_time_ms: number;
  truncated: boolean;
  error: string | null;
}

export interface BenchmarkDetail {
  id: string;
  question: string;
  difficulty: string;
  category: string;
  reference_sql: string;
  generated_sql: string | null;
  execution_success: boolean;
  result_match: boolean;
  error: string | null;
  latency_ms: number;
}

export interface EvaluationResult {
  total: number;
  executed_count: number;
  correct_count: number;
  accuracy: number;
  invalid_sql_count: number;
  failed_count: number;
  avg_latency_ms: number;
  accuracy_by_difficulty: Record<string, number>;
  accuracy_by_category: Record<string, number>;
  details: BenchmarkDetail[];
  strategy: string;
  timestamp: string;
}

export interface PromptSection {
  title: string;
  content: string;
}

export interface DashboardStats {
  total_tables: number;
  total_benchmark_questions: number;
  queries_executed: number;
  latest_accuracy: number | null;
  recent_queries: any[];
}

export interface HealthResponse {
  status: string;
  database: string;
  demo_mode: boolean;
}
