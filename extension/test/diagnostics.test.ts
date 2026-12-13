/**
 * Diagnostics / Problems-panel integration tests: severity mapping, safe
 * workspace-scoped file resolution, and Problems-panel ingestion formatting.
 *
 * The `vscode` API is stubbed (test/stubs/vscode, installed by
 * scripts/prepare-test-stubs.mjs).
 */
import { strict as assert } from 'node:assert';
import { test, beforeEach } from 'node:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { collectProblemText, TracebackDiagnostics } from '../src/diagnostics';
import type { Analysis } from '../src/backend';
import { makeEvent, makeFrame } from './helpers';
import { resetStub, stubApi, stubState } from './vscode-stub';

beforeEach(() => resetStub());

interface StoredDiagnostic {
  message: string;
  severity: number;
  source?: string;
  range: { start: { line: number; character: number } };
}

function storedFor(fsPath: string): StoredDiagnostic[] | undefined {
  return stubState().collections[0]?.entries.get(fsPath) as StoredDiagnostic[] | undefined;
}

// ---------------------------------------------------------------------------
// Outbound diagnostics (analysis → Problems panel)
// ---------------------------------------------------------------------------

test('publish maps severity, source, title, and first fix step onto diagnostics', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'traceback-test-'));
  const filePath = path.join(dir, 'app.js');
  fs.writeFileSync(filePath, '');
  stubState().workspaceFolders = [{ uri: { fsPath: dir } }];

  const analysis: Analysis = {
    source: 'baseline',
    summary: 'Syntax error near line 3.',
    how_to_fix: ['Check the colon on line 3.', 'Second step (not shown).'],
  };
  const event = makeEvent({
    severity: 'critical',
    category: 'syntax',
    frames: [makeFrame({ file: 'app.js', line: 3, column: 5 })],
  });

  const count = new TracebackDiagnostics().publish(event, analysis);
  assert.equal(count, 1);

  const d = storedFor(filePath)?.[0];
  assert.ok(d);
  assert.equal(d.severity, 0); // DiagnosticSeverity.Error
  assert.equal(d.source, 'Traceback (syntax)');
  assert.ok(d.message.startsWith('Syntax error near line 3.'));
  assert.ok(d.message.includes('First step: Check the colon on line 3.'));
  assert.ok(!d.message.includes('Second step'));
  assert.equal(d.range.start.line, 2); // 0-based
  assert.equal(d.range.start.character, 4); // 0-based

  fs.rmSync(dir, { recursive: true, force: true });
});

test('publish maps medium to Warning and low to Information', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'traceback-test-'));
  const medium = path.join(dir, 'medium.py');
  const low = path.join(dir, 'low.py');
  fs.writeFileSync(medium, '');
  fs.writeFileSync(low, '');
  stubState().workspaceFolders = [{ uri: { fsPath: dir } }];

  // One instance per publish(): publish() clears its collection first, so a
  // shared instance would wipe the earlier file's diagnostic.
  new TracebackDiagnostics().publish(
    makeEvent({ severity: 'medium', frames: [makeFrame({ file: 'medium.py', line: 1 })] }),
    null
  );
  new TracebackDiagnostics().publish(
    makeEvent({ severity: 'low', frames: [makeFrame({ file: 'low.py', line: 1 })] }),
    null
  );

  const mediumDiag = (stubState().diagnostics.get(medium) as StoredDiagnostic[])?.[0];
  const lowDiag = (stubState().diagnostics.get(low) as StoredDiagnostic[])?.[0];
  assert.equal(mediumDiag?.severity, 1); // Warning
  assert.equal(lowDiag?.severity, 2); // Information

  fs.rmSync(dir, { recursive: true, force: true });
});

test('publish skips frames that cannot be resolved safely inside the workspace', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'traceback-test-'));
  fs.writeFileSync(path.join(dir, 'ok.py'), '');
  stubState().workspaceFolders = [{ uri: { fsPath: dir } }];

  const event = makeEvent({
    frames: [
      makeFrame({ file: '/etc/passwd', line: 1 }), // absolute, outside workspace
      makeFrame({ file: '../../etc/shadow', line: 2 }), // escapes via ..
      makeFrame({ file: 'missing.py', line: 3 }), // does not exist
      makeFrame({ file: 'ok.py', line: 0 }), // invalid line number
      makeFrame({ file: null, line: 4 }), // no file at all
    ],
  });

  const count = new TracebackDiagnostics().publish(event, null);
  assert.equal(count, 0);
  for (const collection of stubState().collections) {
    assert.equal(collection.entries.size, 0);
  }

  fs.rmSync(dir, { recursive: true, force: true });
});

test('publish is a no-op without workspace folders', () => {
  const count = new TracebackDiagnostics().publish(makeEvent(), null);
  assert.equal(count, 0);
});

// ---------------------------------------------------------------------------
// Inbound: Problems panel → parser-friendly text
// ---------------------------------------------------------------------------

test('collectProblemText formats problems as parser-friendly text', () => {
  const api = stubApi();
  const fsPath = '/home/dev/app.js';
  // The stub's Uri is a minimal runtime object; cast for the typed API.
  const uri = api.Uri.file(fsPath) as unknown as Parameters<typeof collectProblemText>[0];
  const diagnostic = new api.Diagnostic(
    new api.Range(9, 2, 9, 10),
    'x is not a function\nmore detail that should be cut',
    api.DiagnosticSeverity.Error
  );
  diagnostic.source = 'ts';
  stubState().diagnostics.set(fsPath, [diagnostic]);

  const text = collectProblemText(uri);
  assert.ok(text.includes(`--- Problems for ${fsPath} ---`));
  assert.ok(text.includes('error: ts: x is not a function'));
  assert.ok(text.includes(`at ${fsPath}:10:3`)); // 1-based in output
  assert.ok(!text.includes('more detail')); // only the first line of the message
});

test('collectProblemText caps each file at 20 diagnostics', () => {
  const api = stubApi();
  const fsPath = '/many/problems.js';
  const diagnostics = Array.from({ length: 25 }, (_, i) =>
    new api.Diagnostic(
      new api.Range(i, 0, i, 1),
      `problem number ${i}`,
      api.DiagnosticSeverity.Warning
    )
  );
  stubState().diagnostics.set(fsPath, diagnostics);

  const text = collectProblemText();
  assert.equal(text.split('problem number ').length - 1, 20);
});

test('collectProblemText returns an empty string when there are no problems', () => {
  assert.equal(collectProblemText(), '');
  assert.equal(
    collectProblemText(stubApi().Uri.file('/no/problems.js') as unknown as Parameters<
      typeof collectProblemText
    >[0]),
    ''
  );
});
