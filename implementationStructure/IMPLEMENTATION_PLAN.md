Act as a senior full-stack software engineer, VS Code extension developer, UI/UX designer, QA engineer, and open-source maintainer.

Your objective is to transform the existing Traceback application into a professionally released, accessible, open-source debugging and learning platform for beginner Computer Science and Software Development students.

Repository: https://github.com/ShervinBabaei2007/Traceback

Preserve the existing application, architecture, database, educational features, design system, and working functionality. Inspect the repository before making changes. Do not rebuild the project from scratch or introduce unnecessary complexity.

# Phase 1 — VS Code Extension

Create an official Traceback VS Code extension that integrates the existing application directly into a student's development workflow.

Use TypeScript, the official VS Code Extension API, and established VS Code extension development conventions. Reuse the existing FastAPI backend and PolyStrata integration rather than duplicating business logic.

Implement the following functionality:

- A dedicated Traceback sidebar with a clean, beginner-friendly interface.
- A command to analyze selected error messages.
- A command to paste and analyze application logs.
- Integration with VS Code's diagnostics and Problems panel through supported APIs.
- Context-menu actions for analyzing selected text.
- Plain-English explanations of programming errors.
- Progressive debugging hints.
- Illustrative code examples showing possible corrections.
- Programming concept explanations.
- Navigation to affected source files and line numbers when the paths can be resolved safely within the workspace.
- Expandable technical details.
- Error history through the existing Traceback backend.
- Beginner and Advanced explanation modes.
- Configurable local backend URL.
- Clear backend and AI connection indicators.
- Helpful onboarding and setup instructions.
- Graceful handling of unavailable backend or inference services.
- A command to open the complete Traceback web application.

Use native VS Code components wherever possible. Use the official Webview API only where a richer interface is genuinely necessary. Respect VS Code themes, accessibility settings, and keyboard navigation.

Keep all analysis local by default. Do not automatically transmit workspace contents, execute AI-generated commands, modify source code, or collect telemetry. Require explicit user interaction before submitting source code for analysis.

Package the extension into an installable VSIX file using the official VS Code extension packaging tools. Prepare its Marketplace metadata, README, icon, screenshots, versioning, and publishing instructions.

Do not publish the extension to the Marketplace without my explicit authorization or required credentials.

# Phase 2 — Public Interactive Demo

Create a public-facing demonstration mode so recruiters, instructors, and students can experience Traceback without installing PolyStrata or owning powerful hardware.

The demo must include:

- A polished, responsive landing page.
- Interactive Python and JavaScript error examples.
- Pre-generated, technically accurate example analyses.
- Guided debugging exercises.
- Progressive hints.
- Before-and-after code examples.
- Demonstrations of error fingerprinting and duplicate detection.
- Clear explanations of local AI and privacy benefits.
- Links to the GitHub repository, installation instructions, and VS Code extension.

Clearly label pre-generated analyses as demonstration content. Do not pretend that the public demo is performing live AI inference.

The demo should work without a running backend or local inference server whenever practical. Reuse existing frontend components rather than creating a separate duplicate application.

Prepare the demo for deployment through an appropriate free static hosting service, preferably GitHub Pages if compatible with the existing architecture.

Do not deploy publicly without authorization. Provide exact deployment instructions and verify the production build.

# Phase 3 — Installation and Developer Experience

Make Traceback easy to install and use.

Implement:

- A simple one-command setup script for supported environments.
- Clear manual installation instructions.
- Docker and Docker Compose support where useful.
- Environment configuration examples.
- Backend health checks.
- Helpful startup error messages.
- Automatic database initialization.
- Clear instructions for connecting a local AI inference server.
- A documented development workflow.
- Cross-platform considerations for Linux, Windows, and macOS.

Keep Docker optional. Users should still be able to install and run Traceback directly.

Do not bundle enormous model files into Docker images or automatically download AI models without explicit user consent.

# Phase 4 — Local AI Provider Compatibility

Make the existing AI integration more flexible without overengineering it.

Retain PolyStrata as the primary supported inference engine. Add compatibility with other local OpenAI-compatible inference endpoints, such as Ollama, LM Studio, and llama.cpp, where their documented APIs support the required functionality.

Implement a simple, readable provider configuration with:

- Configurable endpoint.
- Configurable model identifier.
- Connection testing.
- Request timeouts.
- Structured response validation.
- Graceful offline behavior.
- Helpful configuration errors.

Do not introduce a complicated plugin framework or unnecessary abstraction layers.

Only claim compatibility with providers that have actually been tested. Clearly distinguish verified integrations from expected compatibility.

# Phase 5 — Testing, Benchmarks, and CI/CD

Improve reliability and establish professional engineering practices.

Implement or improve automated tests for:

- Python and JavaScript stack trace parsing.
- Error categorization.
- Error fingerprinting.
- Duplicate detection.
- Multiple errors in one log.
- Structured AI response validation.
- Invalid and malicious inputs.
- Prompt injection resistance.
- Offline inference behavior.
- API endpoints.
- VS Code extension functionality.
- Public demonstration mode.
- Important frontend interactions.

Create GitHub Actions workflows that automatically run relevant checks on pushes and pull requests:

- Backend tests.
- Frontend type checking.
- Frontend production build.
- Extension compilation and packaging.
- Appropriate linting and formatting checks.

Create a reproducible benchmark suite using deliberately broken Python and JavaScript programs.

Measure actual results for:

- Stack trace parsing accuracy.
- Error categorization accuracy.
- Duplicate detection accuracy.
- AI diagnostic accuracy, where live inference is available.
- Analysis response latency.
- Behavior when the AI server is unavailable.

Use clearly defined evaluation criteria and representative test fixtures.

Never fabricate benchmark results, test outcomes, performance improvements, user feedback, or adoption statistics.

# Phase 6 — Professional Open-Source Release

Prepare Traceback for a professional GitHub release.

Create or improve:

- README.md
- CONTRIBUTING.md
- CODE_OF_CONDUCT.md
- SECURITY.md
- CHANGELOG.md
- LICENSE
- DEVELOPMENT_PROGRESS.md
- INTERVIEW_GUIDE.md
- PORTFOLIO_CASE_STUDY.md
- GitHub issue templates
- Pull request template
- Release packaging
- Semantic versioning
- Architecture documentation
- Mermaid architecture and data flow diagrams
- Troubleshooting documentation

Preserve the project's existing license unless a change is explicitly authorized.

The README should clearly communicate:

1. The problem Traceback solves.
2. Its intended audience.
3. Key functionality.
4. Screenshots and demonstrations.
5. Installation instructions.
6. VS Code extension usage.
7. Local AI configuration.
8. Application architecture.
9. Privacy and security considerations.
10. Verified benchmark results.
11. Known limitations.
12. Contribution instructions.

Prepare a professional v1.0.0 release candidate if the application satisfies its release criteria. Do not publish a GitHub release, push commits, or create public announcements without my authorization.

# Phase 7 — Portfolio and Resume Preparation

Create a compelling but truthful portfolio case study explaining:

- The difficulty beginner programmers experience when interpreting errors.
- Why Traceback was created.
- The intended educational impact.
- The application's architecture.
- Deterministic algorithms and AI integration.
- Technical challenges and their solutions.
- VS Code extension development.
- Local-first privacy decisions.
- Testing methodology.
- Actual benchmark results.
- Design decisions and trade-offs.
- Known limitations and future improvements.

Create three concise, technically meaningful resume bullet points based exclusively on implemented and verified functionality.

Create a professional LinkedIn launch post and a 60–90 second demonstration video script.

Do not invent users, testimonials, adoption numbers, performance improvements, or educational outcomes. Accurately describe the use of AI-assisted development.

# Code Quality and Simplicity

This project must remain understandable to a junior full-stack software engineer. I need to confidently explain the entire architecture and its important implementation details during technical interviews.

Strictly follow these requirements:

- Use clear, descriptive variable, function, component, and file names.
- Write straightforward, readable code.
- Avoid unnecessary technical jargon.
- Avoid complicated one-liners and deeply nested logic.
- Avoid unnecessary design patterns, abstractions, and inheritance.
- Prefer standard language and framework conventions.
- Keep functions and components focused.
- Use meaningful comments explaining important decisions.
- Reuse existing functionality.
- Avoid unnecessary dependencies.
- Avoid premature optimization.
- Maintain strong typing without excessively complicated type definitions.
- Keep the folder structure intuitive.
- Prefer established third-party libraries over unnecessary custom implementations.

When two implementations are equally effective, always choose the one that is easier to understand, explain, test, and maintain.

Do not make the project unnecessarily sophisticated just to demonstrate technical expertise.

# Git Commit Requirements

Use Git continuously throughout development.

- Inspect the existing repository and Git status before beginning.
- Preserve existing commits and unrelated user changes.
- Work in small, logical increments.
- Create a commit after approximately every 3–4 related source files are created or modified.
- Keep commits focused on individual features or fixes.
- Review changes before staging them.
- Run relevant tests before committing.
- Use clear Conventional Commit messages.
- Never knowingly commit broken functionality.
- Never commit credentials, sensitive logs, local databases, model files, node_modules, virtual environments, or generated build artifacts unless intentionally required for distribution.
- Do not fabricate commit dates or authorship.
- Do not rewrite Git history.
- Do not push to GitHub without authorization.

Example commit messages:

feat(extension): add Traceback sidebar

feat(extension): integrate editor diagnostics

feat(extension): add local backend connection settings

feat(demo): introduce interactive debugging examples

feat(ai): support configurable local inference endpoints

feat(setup): simplify local installation

test: expand stack trace parsing coverage

ci: automate backend and frontend validation

docs: document extension installation

docs: prepare open-source release

Do not artificially split changes that must remain together for the application to work.

# Context and Execution Management

Work autonomously using actual filesystem and terminal tools.

Do not merely provide code examples, plans, or instructions. Implement the features, install necessary project dependencies, execute tests, fix errors, build distributable artifacts, and commit working changes.

Complete each phase before proceeding to the next. Preserve a working application throughout development.

Manage the context window efficiently:

- Read only relevant files.
- Avoid repeatedly scanning the entire repository.
- Keep terminal output concise.
- Avoid unnecessarily lengthy reasoning.
- Update DEVELOPMENT_PROGRESS.md after each milestone.
- Record completed features, remaining tasks, recent commits, test results, and known issues before context compaction.
- Resume from the documented state after compaction.

Do not use sudo, modify unrelated system settings, expose secrets, execute destructive commands, or modify files outside the project without authorization.

Prioritize correctness, simplicity, accessibility, educational usefulness, maintainability, and verified functionality over the number of features implemented.

# Definition of Done

The project is ready when:

- The original web application remains fully functional.
- The VS Code extension is implemented, compiled, and packaged into an installable VSIX.
- The public interactive demo works without requiring local AI.
- Installation instructions are reproducible.
- PolyStrata integration remains functional.
- Alternative provider compatibility is accurately documented.
- Backend tests pass.
- Frontend production builds succeed.
- Extension checks pass.
- GitHub Actions workflows are configured.
- Actual benchmark results and limitations are documented.
- Professional release documentation is complete.
- Portfolio, resume, and LinkedIn materials are prepared.
- Git history contains clear, incremental development commits.
- No unfinished placeholder functionality is presented as complete.

Begin by inspecting the existing repository, briefly documenting your implementation plan, and then immediately implementing the VS Code extension.

Continue through all remaining phases autonomously. Report genuine blockers when necessary. Do not stop after presenting a plan.
