# Traceback v1.2.0 — Community-Driven Improvements

## Objective

Improve Traceback based on two genuine pieces of community feedback received after its public release.

Repository: https://github.com/ShervinBabaei2007/Traceback

Traceback already has a working web application, published VS Code extension, interactive public demo, local AI integration, progressive debugging hints, beginner and advanced modes, automated tests, CI/CD, and professional documentation.

Treat IMPLEMENTATION.md as completed historical context.

Do not rebuild, redesign, or unnecessarily refactor existing functionality. Inspect the current implementation and extend its existing architecture, components, APIs, design system, and testing infrastructure.

Follow all global AGENTS.md engineering standards.

## Phase 1 — GitHub Issue Creation

Before modifying application code, inspect existing GitHub issues to avoid duplicates.

Use the authenticated GitHub CLI to create the following two public issues.

### Issue 1: Introduce optional guided learning mode

Labels: enhancement, community-feedback, UX

Original Reddit feedback:

> Love the idea of teaching instead of just fixing. As a product designer, I'm curious how you stop people from skipping the explanation. When I'm stuck, I just want the answer, so I'd probably look for the "just fix it" button. Do you hide the fix until they try once, or is it more like hints first?

Document:

- Original community feedback.
- Current implementation and behavior.
- Identified usability and educational concerns.
- Proposed solution.
- Design considerations and trade-offs.
- Implementation checklist.
- Acceptance criteria.

### Issue 2: Expand benchmarks and publish reproducible results

Labels: enhancement, community-feedback, testing, benchmarks

Original Reddit feedback:

> Median latency is a good start, but 21 cases is barely a smoke test. Raw logs or a CSV dump would actually prove the deterministic pipeline isn't just hitting the easy cases.

Document:

- Original community feedback.
- Limitations of the existing 21-case benchmark.
- Proposed dataset expansion.
- External dataset sources.
- Benchmark transparency requirements.
- Implementation checklist.
- Acceptance criteria.

Create missing labels where appropriate.

Preserve the original feedback accurately. Do not invent Reddit usernames, comment URLs, or additional feedback.

Record the actual GitHub issue numbers and URLs. Reference them in relevant commits, documentation, and changelog entries.

If GitHub authentication is unavailable, prepare complete issue drafts locally and report the blocker. Continue local implementation where possible.

## Phase 2 — Optional Guided Learning Experience

Inspect the existing beginner mode, advanced mode, progressive hints, practice exercises, and learning progress tracking.

Extend the current learning experience instead of introducing an unnecessary parallel system.

### Functional Requirements

- Introduce an optional guided learning mode.
- Present a plain-English explanation of the error.
- Encourage students to attempt a solution before revealing the suggested correction.
- Allow students to enter or describe their attempted solution.
- Reveal hints progressively, one at a time.
- Explain relevant programming concepts.
- Provide an illustrative correction and explain why it works.
- Allow users to skip the attempt and reveal the solution when genuinely stuck.
- Preserve existing beginner and advanced modes.
- Preserve existing learning progress and practice functionality.
- Avoid automatically modifying source code or executing AI-generated commands.

### User Experience Requirements

The experience should encourage independent problem-solving without creating unnecessary frustration.

Users must remain in control of their learning experience.

- Use existing shadcn/ui components and design conventions where applicable.
- Maintain a consistent experience across the web application, public demo, and VS Code extension where practical.
- Provide clear instructions and meaningful feedback.
- Maintain keyboard accessibility.
- Maintain responsive layouts.
- Avoid unnecessary animations or visual complexity.
- Clearly distinguish educational hints from suggested solutions.
- Preserve existing functionality for experienced developers.

Do not claim that guided learning improves educational outcomes until genuine student testing supports that conclusion.

### Acceptance Criteria

- Guided learning is optional.
- Users can attempt a solution before revealing the correction.
- Hints remain progressive.
- Users can skip without being blocked.
- Existing learning modes remain functional.
- Relevant automated tests pass.
- Existing application behavior is not unintentionally changed.

## Phase 3 — Comprehensive Benchmark Expansion

Expand the existing deterministic benchmark from 21 cases to approximately 500 diverse, independently verifiable cases.

Do not generate the entire dataset using AI.

Aim for approximately 70% externally sourced or independently reproduced examples and 30% existing or synthetic examples, subject to availability, licensing, relevance, and quality.

### External Dataset Sources

Investigate suitable examples from:

1. BugsInPy  
   https://github.com/soarsmu/BugsInPy

2. BugsJS  
   https://github.com/BugsJS/bug-dataset

3. PyResBugs  
   https://github.com/dessertlab/PyResBugs

4. CPython traceback tests  
   https://github.com/python/cpython/blob/main/Lib/test/test_traceback.py

5. Error Stack Parser  
   https://github.com/stacktracejs/error-stack-parser

6. Stacktrace Parser  
   https://github.com/errwischt/stacktrace-parser

Additional reputable open-source sources may be used if they provide relevant and legally reusable test fixtures.

### Target Dataset Composition

Use the following as flexible collection targets:

| Source                           | Target |
| -------------------------------- | -----: |
| Existing Traceback benchmark     |     21 |
| BugsInPy                         |    100 |
| BugsJS                           |    100 |
| CPython traceback fixtures       |     75 |
| JavaScript stack parser fixtures |     75 |
| Additional synthetic edge cases  |    129 |
| Total                            |    500 |

These are targets, not guaranteed available case counts.

Prioritize meaningful diversity, correctness, licensing compliance, and reproducibility over achieving exactly 500 cases.

### Dataset Collection Requirements

- Verify source licenses before importing or redistributing material.
- Preserve source attribution.
- Record original source URLs.
- Record relevant repository commit hashes.
- Preserve original case identifiers.
- Document whether a case was imported, reproduced, adapted, or synthetically generated.
- Remove sensitive information from logs.
- Deduplicate substantially identical cases.
- Do not inflate the dataset with trivial variations.

Some research datasets contain reproducible software bugs rather than ready-made stack traces.

When necessary, safely reproduce suitable failures in isolated environments and capture their actual error output.

Never blindly execute untrusted third-party code, dependency installation scripts, or historical software projects.

Do not execute external code with access to personal files, credentials, unrestricted network access, or unrelated system resources.

If a source cannot be safely reproduced or legally redistributed, document the limitation and use another suitable source.

### Required Benchmark Coverage

Include diverse examples covering:

- Python exceptions.
- JavaScript exceptions.
- Node.js stack traces.
- Browser stack traces.
- Syntax errors.
- Type errors.
- Reference errors.
- Runtime errors.
- Import and module errors.
- Framework-specific errors.
- Nested exceptions.
- Chained exceptions.
- Asynchronous failures.
- Promise rejections.
- Multiple errors in a single log.
- Malformed stack traces.
- Incomplete logs.
- Windows file paths.
- Linux file paths.
- macOS file paths.
- Unicode and unusual characters.
- Duplicate errors.
- Near-duplicate errors.
- Unsupported formats.
- Non-error logs.
- False-positive detection.

Include both straightforward and difficult examples.

Do not select only cases that Traceback already handles successfully.

### Ground Truth and Evaluation Integrity

Define expected results independently from Traceback's parser output.

Where available, use original source fixtures, documented exception behavior, or independently verified runtime output.

Do not use Traceback's own predictions as expected results.

Clearly identify synthetic cases and the role of AI assistance.

Reserve approximately 20% of the dataset as a separate holdout evaluation set.

Keep related or substantially similar cases within the same dataset split to reduce evaluation leakage.

Freeze holdout inputs and expected results before final evaluation.

Do not inspect holdout failures to tune the parser and then report the same dataset as an independent evaluation.

If the holdout is used for development, disclose this and establish a new independent evaluation set where possible.

## Phase 4 — Benchmark Transparency and Reproducibility

Extend the existing benchmark infrastructure. Avoid replacing working functionality unnecessarily.

Organize benchmark assets using a clear and maintainable structure consistent with the existing repository.

Produce:

- Benchmark datasets.
- Source attribution documentation.
- Raw per-case CSV results.
- Machine-readable JSON summary.
- Benchmark methodology.
- Reproducible execution instructions.
- Hardware and software environment information.
- Documented failed and unsupported cases.

### Raw CSV Requirements

Include appropriate fields such as:

- case_id
- source_name
- source_url
- source_commit
- original_case_id
- language
- origin
- dataset_split
- expected_error_type
- actual_error_type
- expected_category
- actual_category
- expected_stack_frames
- actual_stack_frames
- expected_duplicate_group
- actual_duplicate_group
- latency_ms
- passed
- failure_reason

Use separate metrics where necessary rather than hiding different failure types behind a single overall pass rate.

### Required Metrics

Measure and report:

- Total benchmark cases.
- Dataset composition.
- Error detection accuracy.
- Stack trace parsing accuracy.
- Error categorization accuracy.
- Stack frame extraction accuracy.
- Duplicate detection performance.
- False-positive rate.
- False-negative rate.
- Median latency.
- P95 latency.
- P99 latency.
- Minimum and maximum latency.
- Failed cases.
- Unsupported formats.

Define the calculation and denominator for every reported metric.

Where appropriate, include precision, recall, and F1 scores.

Report development and holdout results separately.

### Performance Methodology

- Use appropriate high-resolution timing.
- Document warm-up behavior.
- Perform repeated measurements where practical.
- Clearly define what operations are included in measured latency.
- Separate deterministic processing from database operations, network requests, and AI inference.
- Record hardware specifications and software versions.
- Record the relevant Git commit.
- Document execution conditions.
- Avoid misleading comparisons between different measurement methods.

Preserve the original benchmark results as historical context where appropriate.

Never fabricate results, discard difficult examples to improve scores, or change expected results merely to make tests pass.

### Reproducibility

Provide a straightforward command that allows another developer to run the benchmark and reproduce the results.

Publish benchmark inputs where licensing permits.

Where redistribution is restricted, provide source references and reproducible retrieval instructions instead.

Clearly document limitations, including dataset representativeness and unsupported stack trace formats.

Do not claim universal real-world accuracy based on benchmark performance.

## Phase 5 — Testing and Regression Prevention

Reuse the existing testing infrastructure.

Add focused tests for:

- Guided learning mode.
- Attempted solutions.
- Progressive hint visibility.
- Solution reveal behavior.
- Skip behavior.
- Existing beginner and advanced modes.
- Learning progress behavior.
- Benchmark dataset validation.
- Expected result validation.
- CSV and JSON result generation.
- Duplicate detection.
- Malformed logs.
- False-positive detection.
- Benchmark reproducibility.

Run all relevant existing checks:

- Backend automated tests.
- Frontend automated tests.
- VS Code extension tests.
- Type checking.
- Linting.
- Frontend production build.
- Extension compilation.
- Extension packaging.
- Public demo build.

Verify that existing functionality remains intact.

Do not weaken existing tests or remove valid assertions to obtain passing results.

Report genuine failures and blockers.

## Phase 6 — Documentation and Release Preparation

Update existing documentation rather than creating unnecessary duplicate files.

Update where applicable:

- README.md
- CHANGELOG.md
- DEVELOPMENT_PROGRESS.md
- Benchmark documentation
- Benchmark methodology
- Source attribution
- Extension documentation
- Public demo documentation
- PORTFOLIO_CASE_STUDY.md
- INTERVIEW_GUIDE.md

Document how both improvements originated from genuine Reddit community feedback.

Explain:

- The original limitation.
- The feedback received.
- The resulting engineering decision.
- The implemented solution.
- The actual verification results.
- Remaining limitations.

Prepare Traceback v1.2.0 if consistent with the existing release history.

Update the interactive demo to demonstrate the guided learning experience where appropriate.

Update the VS Code extension package and Marketplace documentation locally.

Do not publish a new release, deploy the updated demo, or publish the extension without separate authorization.

## Code Quality Requirements

Follow my global AGENTS.md instructions.

The code must remain understandable to a junior full-stack software engineer.

- Use clear and descriptive names.
- Prefer straightforward control flow.
- Reuse existing components and functions.
- Prefer established libraries when justified.
- Avoid unnecessary dependencies.
- Avoid unnecessary abstractions.
- Avoid excessive file fragmentation.
- Preserve existing architecture.
- Avoid unrelated refactoring.
- Write meaningful comments only where helpful.
- Prioritize correctness, readability, security, and maintainability.

Do not introduce complexity merely to make the project appear more technically impressive.

## Git and Issue Tracking Requirements

Use Git continuously throughout development.

- Inspect Git status before making changes.
- Preserve unrelated changes.
- Work in small, logical increments.
- Aim for a commit after approximately 3–4 related source files.
- Do not artificially split logically connected changes.
- Review diffs before staging.
- Run relevant tests before committing.
- Use Conventional Commit messages.
- Reference the actual GitHub issue numbers.
- Update GitHub issues at meaningful milestones.
- Include verified test and benchmark results in issue updates.
- Preserve truthful commit dates and authorship.
- Never rewrite Git history.

Keep issues open until their acceptance criteria are satisfied and corresponding changes are merged into the default branch.

Example commit messages:

- feat(learning): add optional guided debugging mode
- feat(learning): support attempted solutions
- test(learning): verify hint and solution visibility
- test(benchmark): import external Python fixtures
- test(benchmark): expand JavaScript error coverage
- feat(benchmark): export detailed CSV results
- test(benchmark): evaluate independent holdout dataset
- docs(benchmark): document methodology and limitations
- docs: prepare community-driven v1.2.0 update

Include issue references in the appropriate commit messages or bodies.

You are authorized to create and update the two GitHub issues and their relevant labels.

You are not authorized to push code, merge pull requests, deploy changes, publish GitHub releases, or publish Marketplace updates without separate approval.

## Context and Execution Management

Work autonomously using actual filesystem and terminal tools.

Do not merely provide recommendations, plans, or example code.

Implement, test, verify, and commit the requested functionality.

Manage the 128K context window efficiently:

- Read relevant files only.
- Use targeted code searches.
- Avoid repeatedly scanning the repository.
- Avoid reading entire external datasets into model context.
- Use scripts to inspect and process benchmark data.
- Keep terminal output concise.
- Avoid unnecessary parallel agents.
- Avoid lengthy repetitive reasoning.
- Update DEVELOPMENT_PROGRESS.md at meaningful milestones.
- Record completed work, remaining tasks, test results, commits, and blockers.
- Resume from documented progress after context compaction.

Do not use sudo or modify unrelated system settings.

Do not expose secrets or execute destructive commands.

Do not expand the scope beyond the two community-driven improvements.

## Definition of Done

The update is complete when:

- Both GitHub issues are created, or authentication blockers are documented with prepared issue drafts.
- Guided learning mode is implemented and optional.
- Attempted solutions and progressive hints work correctly.
- Users can skip directly to the solution.
- Existing beginner and advanced modes remain functional.
- The web application and extension retain existing functionality.
- The benchmark dataset contains approximately 500 diverse cases, or a justified smaller dataset with meaningful coverage.
- External and synthetic sources are clearly distinguished.
- Dataset attribution and licensing requirements are satisfied.
- Independent expected results are documented.
- A separate holdout evaluation is performed.
- Raw CSV results are generated.
- Summary JSON results are generated.
- Benchmark methodology is documented.
- Actual failures and limitations are disclosed.
- All applicable tests and production builds are verified.
- Documentation and changelog are updated.
- Git commits reference genuine community feedback issues.
- Release preparation is complete.
- No unfinished placeholders are presented as complete.

## Final Completion Report

Provide a concise final report containing:

1. GitHub issue URLs.
2. Guided learning improvements.
3. Actual dataset composition.
4. Number of externally sourced, reproduced, and synthetic cases.
5. Development and holdout benchmark results.
6. Median, P95, and P99 latency.
7. Failed and unsupported cases.
8. Automated test results.
9. Production build results.
10. Relevant Git commits.
11. Release readiness.
12. Remaining limitations and blockers.

Begin by inspecting the existing repository and GitHub issues, then create the two community feedback issues before modifying application code.

Continue through all phases autonomously until the applicable acceptance criteria are satisfied or a genuine blocker requires intervention.
