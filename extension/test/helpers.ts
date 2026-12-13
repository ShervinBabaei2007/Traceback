/**
 * Shared helpers for extension unit tests: fetch mocking, JSON responses,
 * and factories for the backend payload shapes.
 */
import type { ErrorEvent, Frame } from '../src/backend';

export interface FetchCall {
  url: string;
  init?: RequestInit;
}

/** Install a mock fetch and return a handle to inspect calls. */
export function mockFetch(
  responder: (url: string, init?: RequestInit) => Promise<Response>
) {
  const calls: FetchCall[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return responder(url, init);
  };
  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function makeFrame(overrides: Partial<Frame> = {}): Frame {
  return {
    file: null,
    function: null,
    line: null,
    column: null,
    raw: '',
    ...overrides,
  };
}

export function makeEvent(overrides: Partial<ErrorEvent> = {}): ErrorEvent {
  return {
    id: 1,
    fingerprint: 'fp1',
    language: 'python',
    exception_type: 'ZeroDivisionError',
    message: 'division by zero',
    severity: 'high',
    category: 'runtime',
    frames: [],
    affected_files: [],
    raw_log: 'ZeroDivisionError: division by zero',
    source: 'paste',
    filename: null,
    status: 'open',
    analysis: null,
    has_source_code: false,
    created_at: null,
    ...overrides,
  };
}
