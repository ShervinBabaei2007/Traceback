/**
 * Client for the local Traceback FastAPI backend.
 *
 * The extension deliberately contains no analysis logic of its own: it
 * reuses the backend's parsers, categorizer, fingerprinter, and AI
 * integration. This module only speaks HTTP and validates responses.
 *
 * Privacy: requests are only made when the user explicitly analyzes
 * something (command, context menu, or sidebar button). No telemetry,
 * no background traffic except the optional connection indicator ping.
 */

export interface Frame {
  file: string | null;
  function: string | null;
  line: number | null;
  column: number | null;
  raw: string;
}

export type AnalysisMode = 'beginner' | 'advanced';

/** Mirrors the backend AIAnalysis / baseline result shape. */
export interface Analysis {
  summary?: string;
  what_happened?: string;
  where_it_happens?: string;
  why?: string[];
  how_to_fix?: string[];
  code_example?: string;
  concept_to_learn?: string;
  how_to_prevent?: string[];
  hints?: string[];
  root_causes?: string[];
  evidence?: string[];
  recommendations?: string[];
  source: 'ai' | 'baseline';
  model?: string;
  mode?: AnalysisMode;
}

export interface ErrorEvent {
  id: number;
  fingerprint: string;
  language: string;
  exception_type: string | null;
  message: string | null;
  severity: 'low' | 'medium' | 'high' | 'critical';
  category: string;
  frames: Frame[];
  affected_files: string[];
  raw_log: string;
  source: string;
  filename: string | null;
  status: 'open' | 'resolved' | 'ignored';
  analysis: Analysis | null;
  has_source_code: boolean;
  created_at: string | null;
}

export interface AiHealth {
  available: boolean;
  models: string[];
  model_in_use: string;
  error?: string;
}

export interface AnalysisJob {
  id: number;
  fingerprint: string;
  status: 'pending' | 'running' | 'done' | 'failed';
  result: Analysis | null;
  error: string | null;
}

export interface CreateEventResult {
  event: ErrorEvent;
  duplicate_of_existing: boolean;
}

/** Thrown for any connection/HTTP problem, with a user-friendly message. */
export class BackendUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackendUnavailableError';
  }
}

const REQUEST_TIMEOUT_MS = 15_000;

/** Fetch with a hard timeout; converts errors into BackendUnavailableError. */
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    const reason =
      err instanceof Error && err.name === 'AbortError'
        ? `timed out after ${Math.round(timeoutMs / 1000)}s`
        : 'is not reachable';
    throw new BackendUnavailableError(
      `The Traceback backend at ${url.split('/api')[0]} ${reason}. ` +
        `Start it with ./run-dev.sh (or see the extension README) and try again.`
    );
  } finally {
    clearTimeout(timer);
  }
}

/** Minimal structural checks so a malformed backend response fails clearly. */
function assertEventShape(value: unknown): asserts value is ErrorEvent {
  const ev = value as Partial<ErrorEvent> | null;
  if (!ev || typeof ev !== 'object' || typeof ev.id !== 'number' || typeof ev.fingerprint !== 'string') {
    throw new BackendUnavailableError('The backend returned an unexpected event payload.');
  }
}

export class BackendClient {
  constructor(private readonly getBaseUrl: () => string) {}

  private url(pathname: string): string {
    const base = this.getBaseUrl().replace(/\/+$/, '');
    return `${base}${pathname}`;
  }

  private async request<T>(pathname: string, init: RequestInit = {}): Promise<T> {
    const response = await fetchWithTimeout(this.url(pathname), {
      headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      ...init,
    });
    if (!response.ok) {
      let detail = `Request failed (${response.status})`;
      try {
        const body = (await response.json()) as { detail?: unknown };
        if (typeof body?.detail === 'string') {
          detail = body.detail;
        }
      } catch {
        // keep default message
      }
      throw new BackendUnavailableError(detail);
    }
    return (await response.json()) as T;
  }

  /** Cheap liveness probe used by the connection indicator. */
  async health(): Promise<boolean> {
    try {
      const response = await fetchWithTimeout(this.url('/health'), {}, 5_000);
      return response.ok;
    } catch {
      return false;
    }
  }

  async aiHealth(): Promise<AiHealth> {
    try {
      return await this.request<AiHealth>('/api/ai/health');
    } catch {
      return { available: false, models: [], model_in_use: 'unknown' };
    }
  }

  async createEvent(
    text: string,
    options: { filename?: string; sourceCode?: string } = {}
  ): Promise<CreateEventResult> {
    const result = await this.request<CreateEventResult>('/api/events', {
      method: 'POST',
      body: JSON.stringify({
        text,
        filename: options.filename ?? null,
        source_code: options.sourceCode ?? null,
      }),
    });
    assertEventShape(result?.event);
    return result;
  }

  async analyzeGroup(
    fingerprint: string,
    mode: AnalysisMode,
    sourceCode?: string
  ): Promise<{ job_id: number; status: string; mode: AnalysisMode }> {
    return this.request(`/api/groups/${encodeURIComponent(fingerprint)}/analyze`, {
      method: 'POST',
      body: JSON.stringify({ mode, source_code: sourceCode ?? null }),
    });
  }

  async getJob(jobId: number): Promise<AnalysisJob> {
    return this.request<AnalysisJob>(`/api/analysis/jobs/${jobId}`);
  }

  async listEvents(limit = 20): Promise<{ total: number; events: ErrorEvent[] }> {
    const result = await this.request<{ total: number; events: ErrorEvent[] }>(
      `/api/events?limit=${limit}`
    );
    if (!Array.isArray(result?.events)) {
      throw new BackendUnavailableError('The backend returned an unexpected history payload.');
    }
    return result;
  }

  async getEvent(id: number): Promise<ErrorEvent> {
    const event = await this.request<ErrorEvent>(`/api/events/${id}`);
    assertEventShape(event);
    return event;
  }

  /**
   * Record one learning interaction (hint revealed, guided step, ...).
   * Best-effort: callers ignore failures so learning statistics can never
   * disturb an analysis. Guided-mode attempts included here are stored by
   * the backend for progress only — never executed, never sent to an AI.
   */
  async recordProgress(kind: string, detail?: Record<string, unknown>): Promise<void> {
    await this.request('/api/learn/progress', {
      method: 'POST',
      body: JSON.stringify({ kind, detail: detail ?? null }),
    });
  }
}

/**
 * Poll an analysis job until it finishes or the deadline passes.
 * Returns the job; on timeout the last state is returned for display.
 */
export async function pollJob(
  client: BackendClient,
  jobId: number,
  timeoutMs = 120_000,
  intervalMs = 1_000,
  sleep: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms))
): Promise<AnalysisJob> {
  const deadline = Date.now() + timeoutMs;
  let job: AnalysisJob | null = null;
  while (Date.now() < deadline) {
    job = await client.getJob(jobId);
    if (job.status === 'done' || job.status === 'failed') {
      return job;
    }
    await sleep(intervalMs);
  }
  return job ?? { id: jobId, fingerprint: '', status: 'failed', result: null, error: 'Timed out waiting for analysis.' };
}