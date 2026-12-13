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