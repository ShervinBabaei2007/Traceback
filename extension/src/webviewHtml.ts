/**
 * HTML/CSS/JS for the Traceback sidebar webview.
 *
 * Design rules:
 * - Only VS Code theme variables are used, so the panel follows the active
 *   color theme and the user's font size automatically.
 * - Native focusable elements (buttons, links, details) keep keyboard
 *   navigation and screen-reader support working; results live in an
 *   aria-live region.
 * - All content rendered from the backend/AI is inserted via textContent,
 *   never innerHTML, so a malicious log cannot inject markup.
 * - Progressive hints are revealed one at a time with an explicit button.
 * - Guided mode is optional and off by default: the suggested fix stays
 *   hidden until the student submits an attempt or explicitly skips.
 */

export function buildSidebarHtml(nonce: string, webviewAsUri: (path: string) => string): string {
  void webviewAsUri; // reserved for future media assets
  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';" />
<style nonce="${nonce}">
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size);
    color: var(--vscode-foreground);
    background: var(--vscode-sideBar-background);
    margin: 0; padding: 10px 12px 20px;
    line-height: 1.45;
  }
  h1 { font-size: 1.15em; margin: 4px 0 2px; }
  h2 { font-size: 1em; margin: 14px 0 6px; }
  h3 { font-size: 0.95em; margin: 12px 0 4px; }
  p { margin: 6px 0; }
  .muted { opacity: 0.75; }
  .small { font-size: 0.92em; }

  /* Connection badges */
  .conn-row { display: flex; gap: 8px; align-items: center; margin: 6px 0 10px; flex-wrap: wrap; }
  .badge {
    display: inline-flex; align-items: center; gap: 5px;
    border: 1px solid var(--vscode-widget-border, rgba(128,128,128,.35));
    border-radius: 999px; padding: 1px 9px; font-size: 0.85em;
  }
  .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
  .dot.ok { background: var(--vscode-charts-green, #22c55e); }
  .dot.bad { background: var(--vscode-charts-red, #ef4444); }
  .dot.unknown { background: var(--vscode-descriptionForeground, #888); }

  /* Tabs */
  .tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--vscode-widget-border, rgba(128,128,128,.35)); margin-bottom: 10px; }
  .tab {
    background: none; border: none; color: var(--vscode-foreground);
    padding: 6px 10px; cursor: pointer; font: inherit;
    border-bottom: 2px solid transparent;
  }
  .tab[aria-selected="true"] { border-bottom-color: var(--vscode-focusBorder, #007fd4); font-weight: 600; }
  .tab:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); }

  /* Form controls */
  textarea {
    width: 100%; min-height: 110px; resize: vertical;
    background: var(--vscode-input-background); color: var(--vscode-input-foreground);
    border: 1px solid var(--vscode-input-border, rgba(128,128,128,.35));
    font-family: var(--vscode-editor-font-family, monospace); font-size: 0.92em;
    padding: 6px 8px; border-radius: 2px;
  }
  button {
    background: var(--vscode-button-background); color: var(--vscode-button-foreground);
    border: none; padding: 5px 12px; border-radius: 2px; cursor: pointer; font: inherit;
  }
  button:hover { background: var(--vscode-button-hoverBackground); }
  button:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); outline-offset: 1px; }
  button.secondary {
    background: var(--vscode-button-secondaryBackground, rgba(128,128,128,.2));
    color: var(--vscode-button-secondaryForeground, inherit);
  }
  button.secondary:hover { background: var(--vscode-button-secondaryHoverBackground, rgba(128,128,128,.3)); }
  button:disabled { opacity: 0.55; cursor: default; }
  label { display: flex; gap: 6px; align-items: center; margin: 6px 0; cursor: pointer; }
  select {
    background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground);
    border: 1px solid var(--vscode-dropdown-border, rgba(128,128,128,.35));
    font: inherit; padding: 2px 6px;
  }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 8px 0; }

  /* Cards & lists */
  .card {
    border: 1px solid var(--vscode-widget-border, rgba(128,128,128,.35));
    border-radius: 4px; padding: 10px 12px; margin: 10px 0;
    background: var(--vscode-editor-background, transparent);
  }
  .card.setup { border-color: var(--vscode-menuWarningForeground, #d29922); }
  .card.guided { border-color: var(--vscode-focusBorder, #007fd4); }
  ol, ul { margin: 6px 0; padding-left: 20px; }
  li { margin: 4px 0; }
  code, pre {
    font-family: var(--vscode-editor-font-family, monospace);
    background: var(--vscode-textCodeBlock-background, rgba(128,128,128,.12));
    border-radius: 3px;
  }
  code { padding: 1px 4px; font-size: 0.92em; }
  pre { padding: 8px 10px; overflow-x: auto; font-size: 0.88em; }
  details { margin: 8px 0; border: 1px solid var(--vscode-widget-border, rgba(128,128,128,.25)); border-radius: 4px; padding: 6px 10px; }
  summary { cursor: pointer; font-weight: 600; }
  summary:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); }

  .sev { text-transform: capitalize; font-weight: 600; }
  .sev.critical, .sev.high { color: var(--vscode-charts-red, #ef4444); }
  .sev.medium { color: var(--vscode-charts-orange, #d29922); }
  .sev.low { color: var(--vscode-charts-blue, #38bdf8); }

  .link-btn {
    background: none; border: none; color: var(--vscode-textLink-foreground, #3794ff);
    cursor: pointer; padding: 0; font: inherit; text-decoration: underline;
  }
  .frame-row { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }

  .history-item { border-bottom: 1px solid var(--vscode-widget-border, rgba(128,128,128,.2)); padding: 8px 0; }
  .history-item button.history-title {
    background: none; border: none; color: var(--vscode-textLink-foreground, #3794ff);
    cursor: pointer; padding: 0; font: inherit; text-align: left; text-decoration: underline;
  }
  .spinner { display: inline-block; margin-right: 6px; }
  .hidden { display: none; }
  .privacy-note { font-size: 0.85em; opacity: 0.8; margin-top: 8px; }
  .demo-note {
    font-size: 0.85em; padding: 4px 8px; border-radius: 3px;
    background: var(--vscode-notebook-notebookBackground, rgba(128,128,128,.1));
  }
</style>
</head>
<body>
  <h1>Traceback</h1>
  <p class="small muted">Plain-English error explanations, powered by your local backend and AI.</p>

  <div class="conn-row" aria-label="Connection status">
    <span class="badge" id="backend-badge"><span class="dot unknown" id="backend-dot"></span><span id="backend-label">Backend: checking…</span></span>
    <span class="badge" id="ai-badge"><span class="dot unknown" id="ai-dot"></span><span id="ai-label">AI: checking…</span></span>
  </div>

  <div id="onboarding" class="card setup hidden" role="region" aria-label="Setup instructions">
    <h2>Connect to your Traceback backend</h2>
    <p class="small">The extension talks to a small local server (FastAPI) that runs the analysis. Nothing is sent anywhere else.</p>
    <ol class="small">
      <li>Open a terminal in the Traceback project folder.</li>
      <li>Run <code>./run-dev.sh</code> (Linux/macOS) or follow the README for Windows.</li>
      <li>Wait for <code>Uvicorn running on http://127.0.0.1:8000</code>.</li>
      <li>Optional: for AI explanations, start your local model server (PolyStrata, or any OpenAI-compatible server) and set <code>POLYSTRATA_URL</code>.</li>
    </ol>
    <div class="row">
      <button id="retry-connection">Retry connection</button>
      <button class="secondary" id="open-demo">Try the demo (no setup)</button>
      <button class="secondary" id="open-walkthrough">Quick-start guide</button>
      <button class="secondary" id="open-github">Extension README</button>
    </div>
    <p class="small muted">Just want to see what Traceback does? “Try the demo” opens the interactive walkthrough in your browser — no backend needed. If the backend runs on a different port, change the <code>traceback.backendUrl</code> setting.</p>
  </div>

  <div class="tabs" role="tablist" aria-label="Traceback views">
    <button class="tab" id="tab-analyze" role="tab" aria-selected="true" aria-controls="panel-analyze">Analyze</button>
    <button class="tab" id="tab-history" role="tab" aria-selected="false" aria-controls="panel-history">History</button>
  </div>

  <section id="panel-analyze" role="tabpanel" aria-labelledby="tab-analyze">
    <label for="error-input" class="small"><strong>Error message or log</strong></label>
    <textarea id="error-input" placeholder="Paste a Python traceback or JavaScript error here…" aria-describedby="privacy-note"></textarea>
    <div class="row">
      <label class="small" for="mode-select">Mode:</label>
      <select id="mode-select" aria-label="Explanation mode">
        <option value="beginner">Beginner (plain language)</option>
        <option value="advanced">Advanced (technical)</option>
      </select>
      <button id="analyze-btn">Analyze</button>
      <span id="busy-indicator" class="spinner hidden" aria-hidden="true">⏳</span>
    </div>
    <label class="small">
      <input type="checkbox" id="attach-source" />
      Attach current file's source code (sent to your local AI only)
    </label>
    <label class="small">
      <input type="checkbox" id="guided-toggle" />
      Guided mode — try a fix yourself before seeing the suggested one (optional)
    </label>
    <p class="privacy-note" id="privacy-note">
      🔒 Local-first: only the text you analyze is sent, and only to the backend
      you configure. No telemetry, no automatic uploads, and AI suggestions are
      never executed for you.
    </p>

    <div id="results" aria-live="polite"></div>
  </section>

  <section id="panel-history" role="tabpanel" aria-labelledby="tab-history" class="hidden">
    <div class="row">
      <button class="secondary" id="refresh-history">Refresh</button>
      <span class="small muted" id="history-count"></span>
    </div>
    <div id="history-list" aria-live="polite"></div>
  </section>

  <div class="row" style="margin-top:16px">
    <button class="secondary small" id="open-webapp">Open Web App</button>
    <button class="secondary small" id="check-connection">Check connection</button>
    <button class="secondary small" id="clear-diagnostics">Clear diagnostics</button>
  </div>

<script nonce="${nonce}">
(function () {
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);

  const els = {
    input: $('error-input'), mode: $('mode-select'), analyze: $('analyze-btn'),
    attach: $('attach-source'), busy: $('busy-indicator'), results: $('results'),
    guided: $('guided-toggle'),
    onboarding: $('onboarding'), historyList: $('history-list'), historyCount: $('history-count'),
    backendDot: $('backend-dot'), backendLabel: $('backend-label'),
    aiDot: $('ai-dot'), aiLabel: $('ai-label'),
  };

  let state = { backendOk: null, ai: null, busy: false };

  // The most recent analysis outcome, kept so guided-mode progress events
  // can carry the fingerprint even before a result is rendered.
  let lastOutcome = null;

  // Guided-mode session state. The on/off flag lives in the checkbox; this
  // tracks the per-result flow (attempt text, submitted, revealed, skipped).
  // Attempts are stored here for progress only — never executed, never sent
  // to the AI provider.
  const guided = { attempt: '', submitted: false, revealed: false, skipped: false };

  // Re-render hook installed by renderAnalysis so the guided checkbox
  // (outside the results area) can refresh the guided/solution cards.
  let renderGuidedAreas = null;

  function currentFingerprint() {
    return lastOutcome ? lastOutcome.event.fingerprint : null;
  }

  function postProgress(kind, detail) {
    post({ type: 'recordProgress', kind: kind, detail: detail || { fingerprint: currentFingerprint() } });
  }

  function post(message) { vscode.postMessage(message); }

  function setConnection(backendOk, ai) {
    state.backendOk = backendOk; state.ai = ai;
    els.backendDot.className = 'dot ' + (backendOk === null ? 'unknown' : backendOk ? 'ok' : 'bad');
    els.backendLabel.textContent = 'Backend: ' + (backendOk === null ? 'unknown' : backendOk ? 'connected' : 'offline');
    els.aiDot.className = 'dot ' + (!ai ? 'unknown' : ai.available ? 'ok' : 'bad');
    els.aiLabel.textContent = 'AI: ' + (!ai ? 'unknown' : ai.available ? 'ready (' + (ai.model_in_use || 'model') + ')' : 'offline');
    els.onboarding.classList.toggle('hidden', backendOk !== false);
  }

  function setBusy(busy) {
    state.busy = busy;
    els.busy.classList.toggle('hidden', !busy);
    els.analyze.disabled = busy;
    els.analyze.textContent = busy ? 'Analyzing…' : 'Analyze';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // --- Result rendering (all user/backend content goes through textContent) ---

  function renderAnalysis(outcome) {
    const root = els.results;
    root.replaceChildren();
    const ev = outcome.event;
    const analysis = outcome.analysis;

    // A fresh result starts a fresh guided session (mirrors the web app:
    // attempt/reveal state is dropped, but the on/off choice is kept).
    lastOutcome = outcome;
    guided.attempt = '';
    guided.submitted = false;
    guided.revealed = false;
    guided.skipped = false;

    const card = el('div', 'card');
    const title = (ev.exception_type || 'Error') + (ev.message ? ': ' + ev.message : '');
    card.appendChild(el('h2', null, title.slice(0, 300)));
    const meta = el('p', 'small muted');
    meta.textContent = [ev.language, 'category: ' + ev.category, 'severity: ' + ev.severity]
      .filter(Boolean).join(' · ');
    card.appendChild(meta);
    if (outcome.duplicate_of_existing) {
      card.appendChild(el('p', 'small', '♻️ This error matches one you have seen before — it is grouped with existing occurrences in your history.'));
    }
    if (analysis && analysis.source === 'baseline') {
      card.appendChild(el('p', 'demo-note', 'ℹ️ Deterministic baseline explanation (the local AI server is offline or its response was invalid). Start your AI server for richer explanations.'));
    }
    root.appendChild(card);

    if (analysis) {
      const section = (heading, body) => {
        if (!body) return;
        const box = el('div', 'card');
        box.appendChild(el('h3', null, heading));
        if (Array.isArray(body)) {
          const list = el('ul');
          body.forEach((item) => list.appendChild(el('li', null, String(item))));
          box.appendChild(list);
        } else {
          box.appendChild(el('p', 'small', String(body)));
        }
        root.appendChild(box);
      };

      section('What happened', analysis.what_happened || analysis.summary);
      section('Where it happens', analysis.where_it_happens);
      section('Why (hypotheses — verify against your code)', analysis.why);
      // Guided mode: the practice card and the (optionally gated) suggested
      // fix live in separate hosts so either can re-render on its own.
      const guidedHost = el('div');
      const solutionHost = el('div');
      root.appendChild(guidedHost);
      root.appendChild(solutionHost);

      // In guided mode the suggested fix (and the concept/prevention content
      // that goes with it) stays hidden until an attempt is submitted or the
      // student explicitly skips.
      const solutionVisible = () => !els.guided.checked || guided.revealed;

      const renderSolution = () => {
        solutionHost.replaceChildren();
        if (!solutionVisible()) return;
        const section = (heading, body) => {
          if (!body) return;
          const box = el('div', 'card');
          box.appendChild(el('h3', null, heading));
          if (Array.isArray(body)) {
            const list = el('ul');
            body.forEach((item) => list.appendChild(el('li', null, String(item))));
            box.appendChild(list);
          } else {
            box.appendChild(el('p', 'small', String(body)));
          }
          solutionHost.appendChild(box);
        };

        section('How to fix it', analysis.how_to_fix);

        // Illustrative fix snippet — generic teaching code, never the user's
        // actual file. Rendered via textContent inside a <pre> (no HTML).
        if (typeof analysis.code_example === 'string' && analysis.code_example.trim()) {
          const box = el('div', 'card');
          box.appendChild(el('h3', null, 'Possible fix (illustrative)'));
          box.appendChild(el('p', 'small', 'Generic example — adapt it to your own code. Traceback never runs this code for you.'));
          const pre = el('pre');
          pre.textContent = analysis.code_example;
          box.appendChild(pre);
          solutionHost.appendChild(box);
        }

        section('Concept to learn', analysis.concept_to_learn);
        section('How to prevent it', analysis.how_to_prevent);
      };

      const renderGuided = () => {
        guidedHost.replaceChildren();
        if (!els.guided.checked) return;
        const box = el('div', 'card guided');
        box.appendChild(el('h3', null, 'Guided debugging'));

        if (!guided.submitted && !guided.revealed) {
          box.appendChild(el('p', 'small', 'Read the log and the questions above, then try forming your own fix before looking at the suggested correction. Describe what you would change and why — a rough guess is enough.'));
          box.appendChild(el('p', 'small muted', 'Your attempt is kept for progress only: Traceback never runs or grades it, and it is never sent to the AI.'));

          const label = el('label', 'small');
          label.setAttribute('for', 'guided-attempt');
          label.appendChild(document.createTextNode('Your attempted solution'));
          box.appendChild(label);

          const area = el('textarea');
          area.id = 'guided-attempt';
          area.rows = 4;
          area.placeholder = 'e.g. I think the divisor can be zero here, so I would check it before dividing…';
          area.value = guided.attempt;
          area.setAttribute('aria-describedby', 'guided-attempt-help');

          const submitBtn = el('button', 'small', 'I’ve tried a fix');
          submitBtn.disabled = !guided.attempt.trim();
          area.addEventListener('input', () => {
            guided.attempt = area.value;
            submitBtn.disabled = !area.value.trim();
          });
          box.appendChild(area);

          const help = el('p', 'small muted', 'Optional — you can also reveal the progressive hints below one at a time, or skip straight to the fix whenever you like.');
          help.id = 'guided-attempt-help';
          box.appendChild(help);

          const row = el('div', 'row');
          submitBtn.addEventListener('click', () => {
            const text = guided.attempt.trim();
            if (!text) return;
            postProgress('guided_attempt_submitted', {
              fingerprint: ev.fingerprint,
              attempt: text,
              chars: text.length,
            });
            guided.submitted = true;
            renderGuided();
            renderSolution();
          });
          const skipBtn = el('button', 'secondary small', 'Stuck? Just show me the fix');
          skipBtn.addEventListener('click', () => {
            guided.revealed = true;
            guided.skipped = true;
            postProgress('guided_skipped');
            renderGuided();
            renderSolution();
          });
          row.appendChild(submitBtn);
          row.appendChild(skipBtn);
          box.appendChild(row);
        } else if (guided.submitted) {
          box.appendChild(el('p', 'small', guided.revealed
            ? 'Good habit: you formed a hypothesis before reading the answer. Compare it with the suggested fix below.'
            : 'Nice — you tried before looking. Ready to compare your idea with the suggested fix?'));
          const attemptBox = el('div', 'card');
          attemptBox.appendChild(el('p', 'small muted', 'Your attempt'));
          const pre = el('pre');
          pre.style.whiteSpace = 'pre-wrap';
          pre.textContent = guided.attempt;
          attemptBox.appendChild(pre);
          box.appendChild(attemptBox);
          if (!guided.revealed) {
            const compareBtn = el('button', 'small', 'Compare with the suggested fix');
            compareBtn.addEventListener('click', () => {
              guided.revealed = true;
              postProgress('guided_solution_revealed');
              renderGuided();
              renderSolution();
            });
            box.appendChild(compareBtn);
          }
        } else {
          // Revealed via skip, without an attempt.
          box.appendChild(el('p', 'small muted', 'No problem — the suggested fix is below. The progressive hints can help you reconnect the reasoning next time.'));
        }
        guidedHost.appendChild(box);
      };

      renderGuided();
      renderSolution();
      renderGuidedAreas = () => {
        renderGuided();
        renderSolution();
      };

      // Progressive hints: one at a time, revealed by explicit button clicks.
      const hints = Array.isArray(analysis.hints) ? analysis.hints.filter(Boolean) : [];
      if (hints.length > 0) {
        const box = el('div', 'card');
        box.appendChild(el('h3', null, 'Debugging hints'));
        const hintArea = el('div');
        hintArea.setAttribute('aria-live', 'polite');
        const hintBtn = el('button', 'secondary small', 'Show hint 1 of ' + hints.length);
        let shown = 0;
        hintBtn.addEventListener('click', () => {
          if (shown < hints.length) {
            hintArea.appendChild(el('p', 'small', '💡 ' + hints[shown]));
            shown++;
          }
          if (shown >= hints.length) {
            hintBtn.remove();
          } else {
            hintBtn.textContent = 'Show hint ' + (shown + 1) + ' of ' + hints.length;
          }
          postProgress('hint_revealed');
        });
        box.appendChild(hintArea);
        box.appendChild(hintBtn);
        root.appendChild(box);
      }

      // Expandable technical details.
      const details = el('details');
      details.appendChild(el('summary', null, 'Technical details'));
      const info = el('p', 'small muted');
      info.textContent = 'fingerprint: ' + ev.fingerprint.slice(0, 12) + '… · source: ' +
        (analysis.source || 'unknown') + (analysis.model ? ' · model: ' + analysis.model : '') +
        (analysis.mode ? ' · mode: ' + analysis.mode : '');
      details.appendChild(info);
      if (Array.isArray(analysis.evidence) && analysis.evidence.length) {
        const evList = el('ul');
        analysis.evidence.forEach((e) => evList.appendChild(el('li', 'small', String(e))));
        details.appendChild(el('h3', 'small', 'Evidence'));
        details.appendChild(evList);
      }
      if (Array.isArray(ev.frames) && ev.frames.length) {
        details.appendChild(el('h3', 'small', 'Stack frames'));
        ev.frames.slice(0, 12).forEach((frame) => {
          const row = el('div', 'frame-row');
          const label = el('code', null, frame.raw || (frame.file + ':' + (frame.line ?? '?')));
          row.appendChild(label);
          if (frame.resolved) {
            const open = el('button', 'link-btn small', 'open');
            open.setAttribute('aria-label', 'Open ' + frame.file + ' at line ' + frame.line);
            open.addEventListener('click', () =>
              post({ type: 'openFile', path: frame.resolved, line: frame.line, column: frame.column }));
            row.appendChild(open);
          }
          details.appendChild(row);
        });
      }
      root.appendChild(details);

      const logDetails = el('details');
      logDetails.appendChild(el('summary', null, 'Raw log'));
      const pre = el('pre');
      pre.textContent = String(ev.raw_log || '').slice(0, 4000);
      logDetails.appendChild(pre);
      root.appendChild(logDetails);
    }
  }

  // --- History ---

  function renderHistory(payload) {
    els.historyList.replaceChildren();
    els.historyCount.textContent = payload.total + ' total event' + (payload.total === 1 ? '' : 's');
    if (!payload.events.length) {
      els.historyList.appendChild(el('p', 'small muted', 'No errors analyzed yet.'));
      return;
    }
    payload.events.forEach((ev) => {
      const item = el('div', 'history-item');
      const title = (ev.exception_type || 'Error') + (ev.message ? ': ' + ev.message : '');
      const btn = el('button', 'history-title small', title.slice(0, 140));
      btn.addEventListener('click', () => post({ type: 'analyzeEvent', id: ev.id }));
      item.appendChild(btn);
      const meta = el('p', 'small muted');
      const when = ev.created_at ? new Date(ev.created_at).toLocaleString() : '';
      meta.textContent = [ev.language, ev.category, ev.status, when].filter(Boolean).join(' · ');
      item.appendChild(meta);
      els.historyList.appendChild(item);
    });
  }

  // --- Tabs ---

  function selectTab(name) {
    $('tab-analyze').setAttribute('aria-selected', String(name === 'analyze'));
    $('tab-history').setAttribute('aria-selected', String(name === 'history'));
    $('panel-analyze').classList.toggle('hidden', name !== 'analyze');
    $('panel-history').classList.toggle('hidden', name !== 'history');
    if (name === 'history') post({ type: 'loadHistory' });
  }
  $('tab-analyze').addEventListener('click', () => selectTab('analyze'));
  $('tab-history').addEventListener('click', () => selectTab('history'));

  // --- Wiring ---

  els.analyze.addEventListener('click', () => {
    const text = els.input.value.trim();
    if (!text) {
      els.results.replaceChildren();
      const warn = el('p', 'small', 'Paste an error message first, or select text in the editor and use “Analyze Error with Traceback”.');
      els.results.appendChild(warn);
      return;
    }
    post({ type: 'analyze', text: text, mode: els.mode.value, attachSource: els.attach.checked });
  });
  $('retry-connection').addEventListener('click', () => post({ type: 'checkConnection' }));
  $('check-connection').addEventListener('click', () => post({ type: 'checkConnection' }));
  $('open-github').addEventListener('click', () => post({ type: 'openReadme' }));
  $('open-demo').addEventListener('click', () => post({ type: 'openDemo' }));
  $('open-walkthrough').addEventListener('click', () => post({ type: 'openWalkthrough' }));
  $('open-webapp').addEventListener('click', () => post({ type: 'openWebApp' }));
  $('clear-diagnostics').addEventListener('click', () => post({ type: 'clearDiagnostics' }));
  $('refresh-history').addEventListener('click', () => post({ type: 'loadHistory' }));
  els.guided.addEventListener('change', () => {
    // Fresh guided session: drop any previous attempt/reveal state.
    guided.attempt = '';
    guided.submitted = false;
    guided.revealed = false;
    guided.skipped = false;
    if (els.guided.checked) {
      postProgress('guided_started');
    }
    if (renderGuidedAreas) renderGuidedAreas();
  });

  window.addEventListener('message', (event) => {
    const msg = event.data || {};
    switch (msg.type) {
      case 'init':
        setConnection(msg.backendOk, msg.ai);
        if (msg.mode) els.mode.value = msg.mode;
        break;
      case 'connection':
        setConnection(msg.backendOk, msg.ai);
        break;
      case 'busy':
        setBusy(msg.busy);
        break;
      case 'analysis':
        setBusy(false);
        renderAnalysis(msg);
        selectTab('analyze');
        break;
      case 'history':
        renderHistory(msg);
        break;
      case 'error':
        setBusy(false);
        els.results.replaceChildren();
        const errCard = el('div', 'card');
        errCard.appendChild(el('h3', null, 'Something went wrong'));
        errCard.appendChild(el('p', 'small', String(msg.message)));
        els.results.appendChild(errCard);
        break;
      case 'focusInput':
        selectTab('analyze');
        els.input.focus();
        break;
      case 'tab':
        selectTab(msg.tab);
        break;
    }
  });

  post({ type: 'ready' });
})();
</script>
</body>
</html>`;
}