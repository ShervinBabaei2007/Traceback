## What does this PR do?

<!-- One or two sentences: the problem and the change. -->

Closes #

## Type of change

- [ ] Bug fix (non-breaking change that fixes an issue)
- [ ] New feature (non-breaking change that adds functionality)
- [ ] Breaking change (fix or feature that changes existing behavior)
- [ ] Documentation / tests / chore

## Components touched

- [ ] Backend (`backend/`)
- [ ] Frontend (`frontend/`)
- [ ] VS Code extension (`extension/`)
- [ ] Demo mode (`frontend/src/demo/`)
- [ ] Scripts / Docker / CI
- [ ] Documentation

## How was this tested?

<!-- Check what applies and describe anything manual you did. -->

- [ ] `cd backend && .venv/bin/python -m pytest tests/ -q` passes
- [ ] `cd backend && .venv/bin/python -m ruff check app tests` passes
- [ ] `cd frontend && npm test` passes
- [ ] `cd frontend && npm run typecheck:test && npx tsc -b` passes
- [ ] `cd frontend && npm run build` succeeds
- [ ] `cd extension && npm test` passes
- [ ] Manually verified in the browser / VS Code (describe below)

## Screenshots (if UI changed)

## Checklist

- [ ] My code follows the style of the surrounding code (see CONTRIBUTING.md)
- [ ] I added/updated tests for meaningful changes
- [ ] I updated documentation where behavior changed
- [ ] No secrets, databases, or generated artifacts are committed
