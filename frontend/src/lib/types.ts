export interface Frame {
  file: string | null
  function: string | null
  line: number | null
  column: number | null
  raw: string
}

export interface Analysis {
  summary: string
  root_causes: string[]
  evidence: string[]
  recommendations: string[]
  source: 'ai' | 'baseline'
  model?: string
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
  error?: string
}
