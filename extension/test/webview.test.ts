import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { buildSidebarHtml } from '../src/webviewHtml';

test('builds HTML with a nonce and strict CSP', () => {
  const html = buildSidebarHtml('testnonce123', (p) => p);
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(html.includes(`style-src 'nonce-testnonce123'`));
  assert.ok(html.includes(`script-src 'nonce-testnonce123'`));
  assert.ok(html.includes('<!DOCTYPE html>'));
});

test('does not load remote resources or use inline event handlers', () => {
  const html = buildSidebarHtml('n', (p) => p);
  // No external resource loading at all: no src/href attributes anywhere.
  // (The onboarding text mentions http://127.0.0.1:8000 as instructions,
  // which is fine — CSP default-src 'none' blocks any network loading.)
  assert.ok(!/\bsrc\s*=/i.test(html), 'no src= attributes');
  assert.ok(!/\bhref\s*=/i.test(html), 'no href= attributes');
  assert.ok(!/\son\w+\s*=/i.test(html.replace(/addEventListener/g, '')), 'no inline event handler attributes');
});

test('uses textContent-based rendering helpers only', () => {
  const html = buildSidebarHtml('n', (p) => p);
  assert.ok(!html.includes('innerHTML'), 'no innerHTML usage');
  assert.ok(html.includes('textContent'), 'textContent used for dynamic content');
});

test('includes aria-live regions for results and hints', () => {
  const html = buildSidebarHtml('n', (p) => p);
  assert.ok(html.includes('aria-live="polite"'));
  assert.ok(html.includes('role="tablist"'));
  assert.ok(html.includes('aria-selected'));
});

test('renders the illustrative code_example via textContent', () => {
  const html = buildSidebarHtml('n', (p) => p);
  assert.ok(html.includes('Possible fix (illustrative)'));
  assert.ok(html.includes('pre.textContent = analysis.code_example'));
});

test('onboarding card offers demo, walkthrough, and retry actions', () => {
  const html = buildSidebarHtml('n', (p) => p);
  assert.ok(html.includes('id="open-demo"'), 'demo button exists');
  assert.ok(html.includes('id="open-walkthrough"'), 'quick-start button exists');
  assert.ok(html.includes('id="retry-connection"'), 'retry button exists');
  // The buttons must be wired to postMessage, not inline handlers.
  assert.ok(html.includes("post({ type: 'openDemo' })"));
  assert.ok(html.includes("post({ type: 'openWalkthrough' })"));
});