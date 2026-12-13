/**
 * Analyzer orchestration tests: input validation, opt-in source-code
 * privacy, the full event → job → diagnostics flow, and graceful
 * behavior when the backend is down.
 *
 * The `vscode` API is stubbed (test/stubs/vscode, installed by
 * scripts/prepare-test-stubs.mjs); HTTP is mocked with a fake fetch.
 */
import { strict as assert } from 'node:assert';
import { test, beforeEach } from 'node:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { Analyzer, readConfig, reportAnalysisError, resolveSourceCode } from '../src/analyzer';
import { BackendClient, BackendUnavailableError } from '../src/backend';
import { TracebackDiagnostics } from '../src/diagnostics';
import { jsonResponse, makeEvent, makeFrame, mockFetch } from './helpers';
import { resetStub, stubState } from './vscode-stub';

beforeEach(() => resetStub());

function makeAnalyzer(onStateChanged: () => void = () => {}): Analyzer {
  return new Analyzer(
    new BackendClient(() => 'http://127.0.0.1:8000'),
    new TracebackDiagnostics(),
    onStateChanged
  );
}

/** Mock the three endpoints analyzeText touches, in order. */
function mockBackend(event: ReturnType<typeof makeEvent>, result?: unknown) {
  return mockFetch(async (url) => {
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
        result: result ?? { source: 'baseline', summary: 'Divided by zero in calc.py.' },
        error: null,
      });
    }
    throw new Error(`unexpected URL in test: ${url}`);
  });
}

// ---------------------------------------------------------------------------
// Configuration reading
// ---------------------------------------------------------------------------

test('readConfig falls back to sane defaults', () => {
  const config = readConfig();
  assert.equal(config.backendUrl, 'http://127.0.0.1:8000');
  assert.equal(config.webAppUrl, 'http://localhost:5173');
  assert.equal(config.mode, 'beginner');
  assert.equal(config.attachCurrentFileSource, false);
  assert.equal(config.showStatusBar, true);
});

test('readConfig picks up user settings', () => {
  stubState().config = {
    backendUrl: 'http://192.168.1.5:8000',
    explanationMode: 'advanced',
    attachCurrentFileSource: true,
  };
  const config = readConfig();
  assert.equal(config.backendUrl, 'http://192.168.1.5:8000');
  assert.equal(config.mode, 'advanced');
  assert.equal(config.attachCurrentFileSource, true);
});

// ---------------------------------------------------------------------------
// Source-code attachment is strictly opt-in
// ---------------------------------------------------------------------------

test('resolveSourceCode sends nothing by default (privacy)', () => {
  stubState().activeTextEditor = {
    document: { uri: { scheme: 'file' }, getText: () => 'secret code' },
  };
  assert.equal(resolveSourceCode({}), undefined);
});

test('resolveSourceCode caps explicit source at 20,000 characters', () => {
  const result = resolveSourceCode({ sourceCode: 'a'.repeat(25_000) });
  assert.equal(result?.length, 20_000);
});

test('resolveSourceCode attaches the active file only when the setting is on', () => {
  stubState().config = { attachCurrentFileSource: true };
  stubState().activeTextEditor = {
    document: { uri: { scheme: 'file' }, getText: () => 'print("hi")' },
  };
  assert.equal(resolveSourceCode({}), 'print("hi")');

  // Untitled (non-file) editors are never attached.
  stubState().activeTextEditor = {
    document: { uri: { scheme: 'untitled' }, getText: () => 'draft' },
  };
  assert.equal(resolveSourceCode({}), undefined);

  // No open editor at all.
  stubState().activeTextEditor = undefined;
  assert.equal(resolveSourceCode({}), undefined);
});

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

test('analyzeText rejects empty input with a friendly message', async () => {
  await assert.rejects(() => makeAnalyzer().analyzeText('   '), /no error text/i);
});

test('analyzeText rejects oversized input', async () => {
  await assert.rejects(
    () => makeAnalyzer().analyzeText('x'.repeat(500_001)),
    /too large/i
  );
});

// ---------------------------------------------------------------------------
// End-to-end flow
// ---------------------------------------------------------------------------

test('analyzeText runs event → job → diagnostics end to end', async () => {
  const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'traceback-test-'));
  const filePath = path.join(workspaceDir, 'calc.py');
  fs.writeFileSync(filePath, 'def divide(a, b):\n    return a / b\n');
  stubState().workspaceFolders = [{ uri: { fsPath: workspaceDir } }];

  const event = makeEvent({
    frames: [
      makeFrame({
        file: 'calc.py',
        function: 'divide',
        line: 5,
        column: 12,
        raw: '  File "calc.py", line 5, in divide',
      }),
    ],
    affected_files: ['calc.py'],
  });
  const mock = mockBackend(event);

  let stateChanges = 0;
  const outcome = await makeAnalyzer(() => stateChanges++).analyzeText(
    'ZeroDivisionError: division by zero',
    { mode: 'beginner' }
  );

  try {
    assert.equal(outcome.created.event.fingerprint, 'fp1');
    assert.equal(outcome.job?.status, 'done');
    assert.equal(outcome.job?.result?.summary, 'Divided by zero in calc.py.');
    assert.equal(outcome.diagnosticsPublished, 1);
    assert.equal(stateChanges, 1);

    // Privacy: no source code was sent even though nothing opted out explicitly.
    const body = JSON.parse(String(mock.calls[0].init?.body));
    assert.equal(body.source_code, null);

    // A diagnostic landed on the resolved workspace file.
    const collection = stubState().collections[0];
    const diagnostics = collection?.entries.get(filePath) as
      | { message: string; source: string; severity: number; range: { start: { line: number; character: number } } }[]
      | undefined;
    assert.equal(diagnostics?.length, 1);
    const d = diagnostics?.[0];
    assert.ok(d?.message.includes('Divided by zero in calc.py.'));
    assert.equal(d?.source, 'Traceback (runtime)');
    assert.equal(d?.severity, 0); // DiagnosticSeverity.Error for high severity
    assert.equal(d?.range.start.line, 4); // 0-based line
    assert.equal(d?.range.start.character, 11); // 0-based column
  } finally {
    mock.restore();
    fs.rmSync(workspaceDir, { recursive: true, force: true });
  }
});

test('analyzeText omits diagnostics when publishDiagnostics is false', async () => {
  const event = makeEvent({ frames: [makeFrame({ file: 'no_such_file.py', line: 3 })] });
  const mock = mockBackend(event);
  try {
    const outcome = await makeAnalyzer().analyzeText('BoomError: boom', {
      publishDiagnostics: false,
    });
    assert.equal(outcome.diagnosticsPublished, 0);
    // No diagnostic collection was ever written to.
    for (const collection of stubState().collections) {
      assert.equal(collection.entries.size, 0);
    }
  } finally {
    mock.restore();
  }
});

test('analyzeText propagates BackendUnavailableError when the backend is down', async () => {
  const mock = mockFetch(async () => {
    throw new Error('ECONNREFUSED');
  });
  try {
    await assert.rejects(
      () => makeAnalyzer().analyzeText('BoomError: boom'),
      BackendUnavailableError
    );
  } finally {
    mock.restore();
  }
});

// ---------------------------------------------------------------------------
// Error reporting with setup help
// ---------------------------------------------------------------------------

test('reportAnalysisError offers setup actions when the backend is down', async () => {
  stubState().nextMessageAction = 'Open Setup Guide';
  await reportAnalysisError(
    new BackendUnavailableError('The Traceback backend at http://127.0.0.1:8000 is not reachable.')
  );

  const stub = stubState();
  assert.equal(stub.messages.length, 1);
  assert.ok(stub.messages[0].message.startsWith('Traceback:'));
  assert.deepEqual(stub.messages[0].actions, ['Open Setup Guide', 'Check Connection']);
  assert.deepEqual(stub.commands.map((c) => c.name), ['traceback.showSetup']);
});

test('reportAnalysisError shows a plain message for other errors', async () => {
  await reportAnalysisError(new Error('something else went wrong'));

  const stub = stubState();
  assert.equal(stub.messages.length, 1);
  assert.ok(stub.messages[0].message.includes('something else went wrong'));
  assert.deepEqual(stub.messages[0].actions, []);
  assert.deepEqual(stub.commands, []);
});
