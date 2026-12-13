import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  BackendClient,
  BackendUnavailableError,
  pollJob,
} from '../src/backend';

/** Install a mock fetch and return a handle to inspect calls. */
function mockFetch(responder: (url: string, init?: RequestInit) => Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const client = new BackendClient(() => 'http://127.0.0.1:8000');

test('createEvent posts text and validates the event shape', async () => {
  const mock = mockFetch(async () =>
    jsonResponse({
      event: { id: 1, fingerprint: 'abc123', frames: [], raw_log: 'x' },
      duplicate_of_existing: false,
    })
  );
  try {
    const result = await client.createEvent('ZeroDivisionError: division by zero');
    assert.equal(result.event.id, 1);
    assert.equal(result.event.fingerprint, 'abc123');
    const body = JSON.parse(String(mock.calls[0].init?.body));
    assert.equal(body.text, 'ZeroDivisionError: division by zero');
  } finally {
    mock.restore();
  }
});

test('createEvent rejects malformed event payloads', async () => {
  const mock = mockFetch(async () => jsonResponse({ event: { nope: true } }));
  try {
    await assert.rejects(() => client.createEvent('boom'), BackendUnavailableError);
  } finally {
    mock.restore();
  }
});

test('health returns false when the backend is unreachable', async () => {
  const mock = mockFetch(async () => {
    throw new Error('ECONNREFUSED');
  });
  try {
    assert.equal(await client.health(), false);
  } finally {
    mock.restore();
  }
});

test('analyzeGroup URL-encodes the fingerprint', async () => {
  const mock = mockFetch(async () => jsonResponse({ job_id: 7, status: 'pending', mode: 'beginner' }));
  try {
    const result = await client.analyzeGroup('fp with spaces/ünicode', 'beginner');
    assert.equal(result.job_id, 7);
    assert.ok(mock.calls[0].url.includes('fp%20with%20spaces'));
  } finally {
    mock.restore();
  }
});

test('non-2xx responses surface the backend detail message', async () => {
  const mock = mockFetch(async () => jsonResponse({ detail: 'Log text exceeds size limit.' }, 413));
  try {
    await assert.rejects(
      () => client.createEvent('x'.repeat(10)),
      (err: Error) => err.message.includes('size limit')
    );
  } finally {
    mock.restore();
  }
});

test('pollJob returns immediately on done', async () => {
  const mock = mockFetch(async () =>
    jsonResponse({ id: 1, fingerprint: 'fp', status: 'done', result: { source: 'baseline' }, error: null })
  );
  try {
    const job = await pollJob(client, 1, 5_000, 1, async () => {});
    assert.equal(job.status, 'done');
    assert.equal(job.result?.source, 'baseline');
    assert.equal(mock.calls.length, 1);
  } finally {
    mock.restore();
  }
});

test('pollJob times out gracefully and reports failure', async () => {
  const mock = mockFetch(async () =>
    jsonResponse({ id: 2, fingerprint: 'fp', status: 'running', result: null, error: null })
  );
  try {
    // Deadline already passed after the first poll (timeout 0).
    const job = await pollJob(client, 2, 0, 1, async () => {});
    assert.equal(job.status, 'failed');
    assert.ok(job.error?.includes('Timed out'));
  } finally {
    mock.restore();
  }
});