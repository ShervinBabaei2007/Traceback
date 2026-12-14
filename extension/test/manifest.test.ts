/**
 * Manifest consistency tests: the package.json contributions (commands,
 * walkthrough) must stay in sync with the code that references them.
 * Catches drift like a walkthrough step pointing at a renamed command.
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';

import { WALKTHROUGH_ID } from '../src/links';

interface Manifest {
  name: string;
  publisher: string;
  activationEvents?: string[];
  contributes: {
    commands?: Array<{ command: string }>;
    walkthroughs?: Array<{
      id: string;
      title: string;
      steps: Array<{ id: string; title: string; command?: string }>;
    }>;
  };
}

// The compiled test runs from out-test/, while the source runs from test/.
// Walk up until we find the extension manifest (name: traceback-debugger).
function findManifestPath(): string {
  let dir = __dirname;
  for (let i = 0; i < 5; i++) {
    const candidate = path.join(dir, 'package.json');
    try {
      const parsed = JSON.parse(readFileSync(candidate, 'utf8'));
      if (parsed.name === 'traceback-debugger' && parsed.contributes) {
        return candidate;
      }
    } catch {
      // not here; keep walking up
    }
    dir = path.dirname(dir);
  }
  throw new Error('could not locate extension/package.json from ' + __dirname);
}

const manifestPath = findManifestPath();
const manifest: Manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

const commandIds = new Set((manifest.contributes.commands ?? []).map((c) => c.command));

test('manifest contributes a gettingStarted walkthrough', () => {
  const walkthroughs = manifest.contributes.walkthroughs ?? [];
  assert.equal(walkthroughs.length, 1, 'exactly one walkthrough');
  const wt = walkthroughs[0];
  assert.equal(wt.id, 'gettingStarted');
  assert.ok(wt.title.length > 0);
  assert.ok(wt.steps.length >= 3, 'walkthrough has concrete steps');
  const ids = wt.steps.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'step ids are unique');
});

test('WALKTHROUGH_ID matches publisher, name, and walkthrough id', () => {
  const wt = (manifest.contributes.walkthroughs ?? [])[0];
  assert.ok(wt, 'walkthrough exists');
  assert.equal(
    WALKTHROUGH_ID,
    `${manifest.publisher}.${manifest.name}#${wt.id}`,
    'WALKTHROUGH_ID in links.ts must match the manifest'
  );
});

test('every walkthrough step command is contributed', () => {
  for (const wt of manifest.contributes.walkthroughs ?? []) {
    for (const step of wt.steps) {
      if (step.command) {
        assert.ok(
          commandIds.has(step.command),
          `step "${step.id}" references unregistered command "${step.command}"`
        );
      }
    }
  }
});

test('openDemo command is contributed and has an activation event', () => {
  assert.ok(commandIds.has('traceback.openDemo'), 'traceback.openDemo is contributed');
  const events = manifest.activationEvents ?? [];
  assert.ok(
    events.includes('onCommand:traceback.openDemo'),
    'openDemo has an activation event'
  );
});
