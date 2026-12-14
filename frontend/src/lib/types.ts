export interface Frame {
  file: string | null
  function: string | null
  line: number | null
  column: number | null
  raw: string
}

export type AnalysisMode = 'beginner' | 'advanced'

/**
 * Result of an AI (or deterministic baseline) analysis.
 *
 * The six educational questions are the primary fields. Fields are optional
 * because analyses cached in the database before the redesign use the older
 * root_causes/evidence/recommendations shape.
 */
export interface Analysis {
  summary?: string
  what_happened?: string
  where_it_happens?: string
  why?: string[]
  how_to_fix?: string[]
  code_example?: string
  concept_to_learn?: string
  how_to_prevent?: string[]
  hints?: string[]
  root_causes?: string[]
  evidence?: string[]
  recommendations?: string[]
  source: 'ai' | 'baseline'
  model?: string
  mode?: AnalysisMode
}

export interface ErrorEvent {
  id: number
  fingerprint: string
  language: string
  exception_type: string | null
  message: string | null
  severity: 'low' | 'medium' | 'high' | 'critical'
  category: string
  frames: Frame[]
  affected_files: string[]
  raw_log: string
  source: string
  filename: string | null
  status: 'open' | 'resolved' | 'ignored'
  analysis: Analysis | null
  /** True when source code was attached. The full text is only on detail. */
  has_source_code: boolean
  /** Full attached source code (detail endpoint only). */
  source_code?: string | null
  created_at: string | null
}

export interface ErrorGroup {
  fingerprint: string
  count: number
  first_seen: string | null
  last_seen: string | null
  open_count: number
  exception_type: string | null
  message: string | null
  category: string
  severity: ErrorEvent['severity']
  language: string
  analysis: Analysis | null
}

export interface GroupDetail {
  fingerprint: string
  count: number
  exception_type: string | null
  message: string | null
  category: string
  severity: ErrorEvent['severity']
  language: string
  analysis: Analysis | null
  events: ErrorEvent[]
}

export interface AnalysisJob {
  id: number
  fingerprint: string
  status: 'pending' | 'running' | 'done' | 'failed'
  result: Analysis | null
  error: string | null
  updated_at: string | null
}

export interface Stats {
  total_events: number
  open: number
  resolved: number
  ignored: number
  unique_groups: number
  by_category: Record<string, number>
  by_severity: Record<string, number>
  by_language: Record<string, number>
  events_per_day: Record<string, number>
  top_groups: {
    fingerprint: string
    count: number
    exception_type: string | null
    message: string
    category: string
    severity: ErrorEvent['severity']
  }[]
}

export interface AiHealth {
  available: boolean
  models: string[]
  model_in_use: string
  /** Base URL of the configured OpenAI-compatible server. */
  endpoint?: string
  /** Why the server is unreachable, when available is false. */
  error_kind?: 'connection' | 'timeout' | 'protocol' | 'http' | 'error'
  /** Whether the configured model is in the server's model list (null = unknown). */
  model_available?: boolean | null
  /** Fix-it suggestion shown when something is misconfigured. */
  hint?: string
  error?: string
}

// ---------------------------------------------------------------------------
// Learning
// ---------------------------------------------------------------------------

export interface GlossaryTerm {
  term: string
  definition: string
}

export interface CategoryLesson {
  category: string
  label: string
  what_happened: string
  concept: string
  concept_text: string
  prevention: string[]
  hints: string[]
}

export interface ExampleSummary {
  id: string
  language: 'python' | 'javascript'
  title: string
  category: string
}

/** A built-in example error with the full worked explanation. */
export interface ExampleError extends ExampleSummary {
  log: string
  what_happened: string
  where: string
  why: string
  fix_steps: string[]
  before_code: string
  after_code: string
  concept: string
  prevention: string
  hints: string[]
}

export type LearningKind =
  | 'analyzed'
  | 'hint_revealed'
  | 'glossary_viewed'
  | 'example_completed'
  | 'exercise_completed'
  | 'mode_changed'
  | 'guided_started'
  | 'guided_attempt_submitted'
  | 'guided_solution_revealed'
  | 'guided_skipped'

export interface LearningProgress {
  total_interactions: number
  counts_by_kind: Record<string, number>
  categories_seen: Record<string, number>
  glossary_terms_viewed: string[]
  glossary_size: number
  examples_completed: string[]
  examples_total: number
  exercises_completed: string[]
  modes_used: string[]
  guided: {
    guided_started: number
    guided_attempt_submitted: number
    guided_solution_revealed: number
    guided_skipped: number
  }
  first_activity: string | null
  last_activity: string | null
}