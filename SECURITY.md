# Security Policy

## Threat model (short version)

Traceback is a **local-first** tool:

- The API binds to `127.0.0.1` by default and has **no authentication**. It
  is designed for a single user on a single machine. Do not expose it to
  your network or the internet.
- The only outbound HTTP request the app makes is to **your own** local
  inference server (`POLYSTRATA_URL`, default `http://localhost:8080/v1`).
  There is no telemetry, no analytics, and no cloud dependency.
- Uploaded logs and optional source code are stored locally in SQLite and
  sent only to your local inference server, and only when you explicitly run
  an AI analysis.

If you deploy Traceback somewhere other than localhost, you are responsible
for adding authentication and TLS in front of it.

## Supported versions

| Version | Supported |
| --- | --- |
| 1.0.x | ✅ |
| < 1.0 | ❌ |

## Reporting a vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Instead, report them privately by emailing **shervinb22@gmail.com** with:

- A description of the vulnerability and its impact.
- Steps to reproduce (ideally a minimal proof of concept).
- The affected component (backend, frontend, VS Code extension, scripts).

You should receive a response within a few days. Once the issue is triaged
you will be kept updated on the fix. Public credit is given after a fix is
released, if you want it.

## Security-relevant design decisions

These are deliberate; reports claiming them as bugs will be closed as
"working as intended" (but discussion is always welcome):

- **AI output is never executed.** Model responses are validated against a
  Pydantic schema and rendered as text. Traceback never runs AI-generated
  commands or code.
- **Prompt-injection hardening.** Log content and user input are treated as
  untrusted data in prompts; the system prompt instructs the model to only
  use information present in the log. Malformed, truncated, or
  schema-violating model output falls back to a deterministic baseline
  analysis instead of being shown.
- **Input caps.** Pastes are capped at 500,000 characters; uploads at 5 MB;
  attached source code at 20,000 characters. Files are decoded as text only
  and never written to disk beyond the SQLite row.
- **The webview in the VS Code extension** renders all content via
  `textContent` under a strict Content-Security-Policy — no HTML from the
  backend is ever injected into the extension UI.
