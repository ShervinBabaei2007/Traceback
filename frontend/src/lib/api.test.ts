import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'

/**
 * Tests for the frontend API client: URL building, JSON bodies, and — most
 * importantly — how backend errors become user-visible Error messages.
 *
 * fetch is stubbed with a minimal object matching what the client uses
 * (ok / status / json), so no real network is involved.
 */

interface FakeResponse {
  ok: boolean
  status: number
  json: () => Promise<unknown>
}

function fakeResponse(status: number, body: unknown, ok = status >= 200 && status < 300): FakeResponse {
  return {
    ok,
    status,
    json: async () => body,
  }
}

function stubFetch(impl: (url: string, init?: RequestInit) => FakeResponse) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString()
    return impl(url, init)
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('request error handling', () => {
  it('surfaces the backend detail message on failure', async () => {
    stubFetch(() => fakeResponse(422, { detail: 'Log is too long (max 500000 characters).' }))
    await expect(api.createEvent('x'.repeat(10))).rejects.toThrow(
      'Log is too long (max 500000 characters).',
    )
  })

  it('stringifies a non-string detail (e.g. FastAPI validation array)', async () => {
    stubFetch(() => fakeResponse(422, { detail: [{ msg: 'field required' }] }))
    await expect(api.stats()).rejects.toThrow('[{"msg":"field required"}]')
  })

  it('falls back to a generic message when the error body is not JSON', async () => {
    const mock = vi.fn(async () => ({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('not json')
      },
    }))
    vi.stubGlobal('fetch', mock)
    await expect(api.stats()).rejects.toThrow('Request failed (500)')
  })
})

describe('createEvent', () => {
  it('POSTs the log text and optional source code to /api/events', async () => {
    const body = { event: { id: 1, fingerprint: 'abc123' }, duplicate_of_existing: false }
    const mock = stubFetch(() => fakeResponse(201, body))

    const result = await api.createEvent('Traceback...\nValueError: bad', undefined, 'def f(): ...')

    expect(result).toEqual(body)
    expect(mock).toHaveBeenCalledTimes(1)
    const [url, init] = mock.mock.calls[0]
    expect(url).toBe('/api/events')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({
      text: 'Traceback...\nValueError: bad',
      filename: undefined,
      source_code: 'def f(): ...',
    })
  })

  it('sends source_code as null when no source is attached', async () => {
    const mock = stubFetch(() => fakeResponse(201, { event: {}, duplicate_of_existing: false }))
    await api.createEvent('log text')
    const [, init] = mock.mock.calls[0]
    expect(JSON.parse(String(init?.body))).toMatchObject({ source_code: null })
  })
})

describe('deleteEvent', () => {
  it('resolves to undefined on a 204 response', async () => {
    stubFetch(() => ({ ok: true, status: 204, json: async () => ({}) }))
    await expect(api.deleteEvent(7)).resolves.toBeUndefined()
  })
})

describe('listEvents', () => {
  it('builds a query string and skips empty or undefined params', async () => {
    const mock = stubFetch(() => fakeResponse(200, { total: 0, events: [] }))
    await api.listEvents({ q: 'ValueError', category: '', status: undefined, limit: 25 })
    const [url] = mock.mock.calls[0]
    expect(url).toBe('/api/events?q=ValueError&limit=25')
  })
})

describe('uploadEvent', () => {
  it('POSTs multipart form data to /api/events/upload', async () => {
    const body = { event: { id: 2 }, duplicate_of_existing: true }
    const mock = stubFetch(() => fakeResponse(201, body))
    const file = new File(['Traceback...'], 'app.log', { type: 'text/plain' })

    const result = await api.uploadEvent(file)

    expect(result).toEqual(body)
    const [url, init] = mock.mock.calls[0]
    expect(url).toBe('/api/events/upload')
    expect(init?.body).toBeInstanceOf(FormData)
  })

  it('throws the backend detail when the upload is rejected', async () => {
    stubFetch(() => fakeResponse(413, { detail: 'File too large' }))
    const file = new File(['x'], 'big.log', { type: 'text/plain' })
    await expect(api.uploadEvent(file)).rejects.toThrow('File too large')
  })
})

describe('analyzeGroup', () => {
  it('defaults to beginner mode and posts the chosen mode', async () => {
    const mock = stubFetch(() => fakeResponse(202, { job_id: 9, status: 'queued', mode: 'advanced' }))
    const result = await api.analyzeGroup('fp-1', { mode: 'advanced' })
    expect(result.job_id).toBe(9)
    const [url, init] = mock.mock.calls[0]
    expect(url).toBe('/api/groups/fp-1/analyze')
    expect(JSON.parse(String(init?.body))).toEqual({ mode: 'advanced', source_code: null })
  })
})
