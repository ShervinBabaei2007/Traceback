import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as path from 'node:path';
import { isInsideWorkspace, resolveFramePath } from '../src/paths';

const EXISTING = new Set([
  '/work/app/main.py',
  '/work/app/utils/helpers.py',
  'C:\\work\\app\\main.py',
]);
const exists = (p: string) => EXISTING.has(p) || EXISTING.has(p.replace(/\//g, path.sep));

test('resolves absolute paths inside the workspace', () => {
  assert.equal(resolveFramePath('/work/app/main.py', ['/work'], exists), '/work/app/main.py');
});

test('resolves relative paths against workspace folders', () => {
  assert.equal(
    resolveFramePath('app/main.py', ['/work'], exists),
    path.resolve('/work', 'app/main.py')
  );
});

test('refuses paths escaping the workspace with ..', () => {
  assert.equal(resolveFramePath('../../etc/passwd', ['/work'], exists), null);
  assert.equal(resolveFramePath('app/../../etc/passwd', ['/work'], exists), null);
});

test('refuses absolute paths outside the workspace', () => {
  assert.equal(resolveFramePath('/etc/passwd', ['/work'], exists), null);
  assert.equal(resolveFramePath('/home/user/secrets.py', ['/work'], exists), null);
});

test('refuses missing files', () => {
  assert.equal(resolveFramePath('app/missing.py', ['/work'], exists), null);
});

test('refuses control characters and empty input', () => {
  assert.equal(resolveFramePath('', ['/work'], exists), null);
  assert.equal(resolveFramePath(null, ['/work'], exists), null);
  assert.equal(resolveFramePath('/work/app\u0000evil.py', ['/work'], exists), null);
  assert.equal(resolveFramePath('/work/app\ninjection.py', ['/work'], exists), null);
});

test('handles file:// URLs from Node ESM traces', () => {
  // Unix-style file URL pointing inside the workspace.
  assert.equal(
    resolveFramePath('file:///work/app/main.py', ['/work'], exists),
    '/work/app/main.py'
  );
});

test('returns null when no workspace folders are open', () => {
  assert.equal(resolveFramePath('app/main.py', [], exists), null);
});

test('isInsideWorkspace rejects siblings and root escapes', () => {
  assert.equal(isInsideWorkspace('/work/app', '/work'), true);
  assert.equal(isInsideWorkspace('/work', '/work'), true); // equal counts as inside
  assert.equal(isInsideWorkspace('/workmate/app', '/work'), false);
  assert.equal(isInsideWorkspace('/etc', '/work'), false);
});