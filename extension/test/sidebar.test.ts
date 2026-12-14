/**
 * Sidebar wiring tests: command-driven analyses (Analyze Selection,
 * Clipboard, Log, Problems panel) must surface their result in the sidebar
 * webview. Regression cover for the "Results are in the sidebar"
 * notification that previously never updated the view.
 */
import { strict as assert } from 'node:assert';
import { test, beforeEach } from 'node:test';

import { Analyzer } from '../src/analyzer';
import { BackendClient } from '../src/backend';
import { TracebackDiagnostics } from '../src/diagnostics';
import { SidebarProvider, analyzeWithFeedback } from '../src/sidebar';
import { jsonResponse, makeEvent, mockFetch } from './helpers';
import { resetStub } from './vscode-stub';

beforeEach(() => resetStub());

function makeAnalyzer(): Analyzer {
  return new Analyzer(
    new BackendClient(() => 'http://127.0.0.1:8000'),
    new TracebackDiagnostics(),
    () => {}
  );
}

test('analyzeWithFeedback hands the outcome to its callback', async () => {
  const event = makeEvent();
  const fetchMock = mockFetch(async (url) => {
    if (url.endsWith('/api/events')) {
      return jsonResponse({ event, duplicate_of_existing: false });
    }
    if (url.includes('/analyze')) {
      return jsonResponse({ job_id: 9, status: 'pending', mode: 'beginner' });
    }
    if (url.includes('/api/analysis/jobs/9')) {
      return jsonResponse({
        id: 9,
        fingerprint: event.fingerprint,
        status: 'done',
        result: { source: 'baseline', summary: 'Divided by zero in calc.py.' },
        error: null,
      });
    }
    throw new Error(`unexpected URL in test: ${url}`);
  });
  try {
    let received: { created: { event: { id: number } } } | undefined;
    const ok = await analyzeWithFeedback(
      makeAnalyzer(),
      'ZeroDivisionError: division by zero',
      'Selection',
      (outcome) => {
        received = outcome;
      }
    );
    assert.equal(ok, true);
    assert.ok(received, 'callback should receive the analyzer outcome');
    assert.equal(received?.created.event.id, 1);
  } finally {
    fetchMock.restore();
  }
});

test('SidebarProvider.showAnalysis posts the analysis into the webview', () => {
  const provider = new SidebarProvider(
    new BackendClient(() => 'http://127.0.0.1:8000'),
    makeAnalyzer(),
    new TracebackDiagnostics(),
    () => {}
  );
  const posted: Array<Record<string, unknown>> = [];
  const internals = provider as unknown as {
    view: { webview: { postMessage: (message: unknown) => Promise<boolean> } } | null;
  };
  internals.view = {
    webview: {
      postMessage: async (message: unknown) => {
        posted.push(message as Record<string, unknown>);
        return true;
      },
    },
  };

  provider.showAnalysis({
    created: { event: makeEvent(), duplicate_of_existing: false },
    job: {
      status: 'done',
      result: { source: 'baseline', summary: 'Divided by zero.' },
      error: null,
    },
    diagnosticsPublished: 2,
  });

  assert.equal(posted.length, 1);
  const message = posted[0] as {
    type: string;
    analysis: { summary: string };
    diagnosticsPublished: number;
  };
  assert.equal(message.type, 'analysis');
  assert.equal(message.analysis.summary, 'Divided by zero.');
  assert.equal(message.diagnosticsPublished, 2);
});

/** Access the private message router the same way the webview host would. */
function routeMessage(provider: SidebarProvider, message: unknown): Promise<void> {
  const internals = provider as unknown as {
    handleMessage: (message: unknown) => Promise<void>;
  };
  return internals.handleMessage(message);
}

test('recordProgress forwards allowed kinds to the backend', async () => {
  const provider = new SidebarProvider(
    new BackendClient(() => 'http://127.0.0.1:8000'),
    makeAnalyzer(),
    new TracebackDiagnostics(),
    () => {}
  );
  const mock = mockFetch(async (url) => {
    if (url.endsWith('/api/learn/progress')) {
      return jsonResponse({ id: 1, kind: 'guided_started', detail: null, created_at: null }, 201);
    }
    throw new Error(`unexpected URL in test: ${url}`);
  });
  try {
    await routeMessage(provider, {
      type: 'recordProgress',
      kind: 'guided_started',
      detail: { fingerprint: 'abc123' },
    });
    assert.equal(mock.calls.length, 1);
    const body = JSON.parse(String(mock.calls[0].init?.body));
    assert.equal(body.kind, 'guided_started');
    assert.deepEqual(body.detail, { fingerprint: 'abc123' });
  } finally {
    mock.restore();
  }
});

test('recordProgress ignores kinds outside the allowlist', async () => {
  const provider = new SidebarProvider(
    new BackendClient(() => 'http://127.0.0.1:8000'),
    makeAnalyzer(),
    new TracebackDiagnostics(),
    () => {}
  );
  const mock = mockFetch(async () => {
    throw new Error('no backend call expected for unknown kinds');
  });
  try {
    await routeMessage(provider, { type: 'recordProgress', kind: 'not-a-real-kind' });
    await routeMessage(provider, { type: 'recordProgress', kind: 'guided_started', detail: 'oops' });
    // The second message has a valid kind but a non-object detail: it is
    // still forwarded, with the malformed detail dropped to null.
    assert.equal(mock.calls.length, 1);
    const body = JSON.parse(String(mock.calls[0].init?.body));
    assert.equal(body.kind, 'guided_started');
    assert.equal(body.detail, null);
  } finally {
    mock.restore();
  }
});

test('recordProgress never surfaces backend failures to the user', async () => {
  const provider = new SidebarProvider(
    new BackendClient(() => 'http://127.0.0.1:8000'),
    makeAnalyzer(),
    new TracebackDiagnostics(),
    () => {}
  );
  const mock = mockFetch(async () => jsonResponse({ detail: 'nope' }, 500));
  try {
    // Must resolve without throwing even though the backend rejects it.
    await routeMessage(provider, { type: 'recordProgress', kind: 'hint_revealed' });
    assert.equal(mock.calls.length, 1);
  } finally {
    mock.restore();
  }
});