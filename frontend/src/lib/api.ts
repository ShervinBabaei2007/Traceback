import type {
  AiHealth,
  AnalysisJob,
  AnalysisMode,
  CategoryLesson,
  ErrorEvent,
  ErrorGroup,
  ExampleError,
  ExampleSummary,
  GlossaryTerm,
  GroupDetail,
  LearningKind,
  LearningProgress,
  Stats,
} from './types'

const BASE = import.meta.env.VITE_API_BASE_URL ?? ''

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  })
  if (!res.ok) {
    let detail = `Request failed (${res.status})`
    try {
      const body = await res.json()
      if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch {
      // keep default message
    }
    throw new Error(detail)
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export const api = {
  createEvent: (text: string, filename?: string, sourceCode?: string) =>
    request<{ event: ErrorEvent; duplicate_of_existing: boolean }>('/api/events', {
      method: 'POST',
      body: JSON.stringify({ text, filename, source_code: sourceCode || null }),
    }),

  getEvent: (id: number) => request<ErrorEvent>(`/api/events/${id}`),

  uploadEvent: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return fetch(`${BASE}/api/events/upload`, { method: 'POST', body: form }).then(async (res) => {
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body?.detail ?? `Upload failed (${res.status})`)
      }
      return res.json() as Promise<{ event: ErrorEvent; duplicate_of_existing: boolean }>
    })
  },

  listEvents: (params: {
    q?: string
    category?: string
    severity?: string
    status?: string
    fingerprint?: string
    limit?: number
    offset?: number
  }) => {
    const sp = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== null) sp.set(k, String(v))
    })
    return request<{ total: number; events: ErrorEvent[] }>(`/api/events?${sp.toString()}`)
  },

  listGroups: (params: { q?: string; category?: string } = {}) => {
    const sp = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v) sp.set(k, v)
    })
    const qs = sp.toString()
    return request<{ groups: ErrorGroup[] }>(`/api/groups${qs ? `?${qs}` : ''}`)
  },

  getGroup: (fingerprint: string) =>
    request<GroupDetail>(`/api/groups/${fingerprint}`),

  updateStatus: (id: number, status: ErrorEvent['status']) =>
    request<ErrorEvent>(`/api/events/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  deleteEvent: (id: number) =>
    request<void>(`/api/events/${id}`, { method: 'DELETE' }),

  analyzeGroup: (fingerprint: string, options: { mode?: AnalysisMode; sourceCode?: string } = {}) =>
    request<{ job_id: number; status: string; mode: AnalysisMode }>(
      `/api/groups/${fingerprint}/analyze`,
      {
        method: 'POST',
        body: JSON.stringify({
          mode: options.mode ?? 'beginner',
          source_code: options.sourceCode || null,
        }),
      },
    ),

  getJob: (jobId: number) => request<AnalysisJob>(`/api/analysis/jobs/${jobId}`),

  stats: () => request<Stats>('/api/stats'),

  aiHealth: () => request<AiHealth>('/api/ai/health'),

  // -- Learning ------------------------------------------------------------

  glossary: () => request<{ terms: GlossaryTerm[] }>('/api/learn/glossary'),

  categories: () => request<{ categories: CategoryLesson[] }>('/api/learn/categories'),

  examples: () => request<{ examples: ExampleSummary[] }>('/api/learn/examples'),

  example: (id: string) => request<ExampleError>(`/api/learn/examples/${id}`),

  recordProgress: (kind: LearningKind, detail?: Record<string, unknown>) =>
    request<{ id: number; kind: LearningKind }>('/api/learn/progress', {
      method: 'POST',
      body: JSON.stringify({ kind, detail: detail ?? null }),
    }),

  progress: () => request<LearningProgress>('/api/learn/progress'),
}