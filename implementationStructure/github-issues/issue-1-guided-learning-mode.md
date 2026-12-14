# Introduce optional guided learning mode

Labels: `enhancement`, `community-feedback`, `UX`

## Original community feedback

Received on Reddit after the public release of Traceback:

> Love the idea of teaching instead of just fixing. As a product designer, I'm curious how you stop people from skipping the explanation. When I'm stuck, I just want the answer, so I'd probably look for the "just fix it" button. Do you hide the fix until they try once, or is it more like hints first?

(Paraphrased/edited only for punctuation; no usernames or URLs are recorded because none were captured.)

## Current implementation and behavior

- Traceback parses an error log, then shows a six-question educational analysis (what happened / where / why / how to fix / concept to learn / how to prevent) via `backend/app/knowledge.py` (`build_lesson_context`) and the local AI (`backend/app/ai.py`).
- `beginner` and `advanced` modes exist, but they only change the AI prompt style (`_BEGINNER_STYLE` / `_ADVANCED_STYLE`); the response shape is identical.
- The "how to fix" answer is revealed **immediately** together with everything else. There is no "try it yourself first" step.
- Progressive hints exist, but only inside the practice-exercises page (`frontend/src/pages/examples.tsx`: hints revealed one at a time, then the worked explanation and before/after code). Real error analyses do not gate the fix behind an attempt.
- Learning interactions are recorded as append-only `LearningEvent` rows (`analyzed`, `hint_revealed`, `glossary_viewed`, `example_completed`, `exercise_completed`, `mode_changed`) and aggregated by `GET /api/learn/progress`.
- The VS Code extension sidebar shows hints progressively ("Show hint 1 of N") but shows the fix immediately; hint reveals are not persisted.

## Identified usability and educational concerns

1. **No attempt-before-answer step for real errors.** The feedback highlights the tension between teaching and "I just want the answer". Today the answer is always shown at once, so the teaching value depends entirely on the user choosing to read instead of skim.
2. **Hints and fixes live in different places.** The nice progressive-hint mechanic only exists for the built-in practice examples, not for the user's own errors.
3. **Users should stay in control.** Any guided experience must not become a obstacle: experienced developers need a visible, one-click path to the fix, and stuck students must be able to skip the attempt without being blocked or guilt-tripped.
4. **Progress is not learning-aware.** The progress system records that hints were revealed, but nothing distinguishes "revealed because I wanted a nudge" from "struggled, then got the answer".

## Proposed solution

Add an **optional guided learning mode** that wraps the existing analysis output — not a parallel system:

- A "Guided mode" toggle (off by default; beginners on by default is *not* assumed — the user decides) next to the existing beginner/advanced controls in the web app and extension.
- When enabled, the analysis panel presents:
  1. **Plain-English explanation** of the error (what/where/why from the existing six-question content).
  2. An **attempt prompt**: "What do you think is wrong? Describe or paste your attempted fix." with a free-text field (also accepting a quick "I have no idea" / skip).
  3. **Progressive hints**, one at a time, from the existing category/example hint content; each reveal is recorded as a `hint_revealed` learning event (extended kinds: `guided_attempt_submitted`, `guided_solution_revealed`, `guided_skipped`).
  4. The **suggested correction** (existing `how_to_fix` + `code_example`), clearly labeled as the suggested fix, with an explanation of *why it works* (concept content).
  5. A **"Just fix it" / skip** affordance visible from the start, revealing the correction immediately without requiring an attempt.
- The user's attempted solution is stored only as learning-event detail (local, never sent to the AI, never executed) and shown back as feedback ("you were looking at the right line — the issue is X") when the existing deterministic category knowledge allows an honest comparison; otherwise neutral acknowledgment. No AI grading of attempts.
- Nothing in the default path changes: analysis, groups, history, AI analyze, practice exercises, and progress aggregation keep working as before.

## Design considerations and trade-offs

- **Optional, never enforced.** The feedback explicitly wants a "just fix it" button; gating the fix behind an attempt would frustrate the exact users the tool serves. Skip must be one click and always available.
- **Deterministic content only.** Attempts are compared against curated knowledge (category lessons, example hints), never graded by the AI, to avoid false confidence and prompt-injection surface from pasted code.
- **No code execution.** Attempted fixes are text; nothing is run, no files are modified.
- **Reuse, don't rebuild.** Hints, six-question content, progress events, shadcn components, and the extension webview hint UI already exist; guided mode mostly re-orders and gates existing content and adds two UI affordances plus new event kinds.
- **Honesty about outcomes.** We will not claim guided learning improves educational outcomes until genuine student testing supports that; the feature is positioned as "supports independent problem-solving", with progress data available for future study.

## Implementation checklist

- [ ] Backend: extend `ProgressRequest` kind pattern with guided-mode event kinds; record attempts/skips/reveals.
- [ ] Backend: endpoint or payload support for guided attempts (store locally, no AI execution).
- [ ] Frontend: guided toggle + attempt UI in the analysis panel (web app), reusing `analysis-parts.tsx`.
- [ ] Frontend: progressive hint reveal one-at-a-time with skip; solution reveal labeled distinctly from hints.
- [ ] Frontend: guided experience mirrored in the public demo (`frontend/src/demo/`).
- [ ] Extension: guided toggle + attempt/hint/skip flow in the sidebar webview.
- [ ] Tests: backend (event kinds, guided endpoints), frontend (toggle, attempt, progressive hints, skip, reveal), extension (webview flow).
- [ ] Docs: README, CHANGELOG, extension README, demo docs updated; progress tracking updated.

## Acceptance criteria

- Guided learning is optional (off by default in the extension/web app; user-controllable everywhere).
- Users can attempt a solution (free text) before the correction is revealed.
- Hints remain progressive — revealed one at a time, never dumped all at once.
- Users can skip the attempt and reveal the solution at any time with one click; they are never blocked.
- Existing beginner and advanced modes, practice exercises, and learning progress keep working unchanged.
- Relevant automated tests pass (backend pytest, frontend vitest, extension node:test), builds stay green.
- No source code is modified or AI-generated commands executed by the feature.