/**
 * Integration with VS Code's Diagnostics / Problems panel.
 *
 * Two directions:
 * 1. Inbound: `analyzeProblems` collects the diagnostics other extensions
 *    (or the language server) reported and analyzes their text.
 * 2. Outbound: after an analysis, affected files/lines get a Traceback
 *    diagnostic so the student sees the explanation next to the error in
 *    the Problems panel and can jump to it.
 *
 * Nothing is auto-analyzed: outbound diagnostics only appear after the user
 * explicitly runs an analysis.
 */
import * as vscode from 'vscode';
import { Analysis, ErrorEvent } from './backend';
import { resolveFramePath } from './paths';

const DIAGNOSTIC_SOURCE = 'Traceback';

function severityFromEvent(event: ErrorEvent): vscode.DiagnosticSeverity {
  switch (event.severity) {
    case 'critical':
    case 'high':
      return vscode.DiagnosticSeverity.Error;
    case 'low':
      return vscode.DiagnosticSeverity.Information;
    default:
      return vscode.DiagnosticSeverity.Warning;
  }
}

export class TracebackDiagnostics {
  private readonly collection: vscode.DiagnosticCollection;

  constructor() {
    this.collection = vscode.languages.createDiagnosticCollection(DIAGNOSTIC_SOURCE);
  }

  /**
   * Show the analysis result as diagnostics on the affected workspace files.
   * Frames that cannot be resolved safely inside the workspace are skipped
   * (their paths are still shown in the sidebar).
   */
  publish(event: ErrorEvent, analysis: Analysis | null): number {
    this.collection.clear();
    const workspaceRoots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
    if (workspaceRoots.length === 0) {
      return 0;
    }

    const title = analysis?.summary
      ?? [event.exception_type, event.message].filter(Boolean).join(': ')
      ?? 'Error analyzed with Traceback';
    const hint = analysis?.how_to_fix?.[0]
      ? `\n\nFirst step: ${analysis.how_to_fix[0]}`
      : '';
    const severity = severityFromEvent(event);
    let count = 0;

    for (const frame of event.frames) {
      const resolved = resolveFramePath(frame.file, workspaceRoots);
      if (!resolved || frame.line == null || frame.line < 1) {
        continue;
      }
      const uri = vscode.Uri.file(resolved);
      const line = Math.max(0, frame.line - 1);
      const column = frame.column != null ? Math.max(0, frame.column - 1) : 0;
      const range = new vscode.Range(line, column, line, Number.MAX_SAFE_INTEGER);
      const diagnostic = new vscode.Diagnostic(range, `${title}${hint}`, severity);
      diagnostic.source = `${DIAGNOSTIC_SOURCE} (${event.category})`;
      this.collection.set(uri, [diagnostic]);
      count++;
    }
    return count;
  }

  clear(): void {
    this.collection.clear();
  }

  dispose(): void {
    this.collection.dispose();
  }
}

/**
 * Collect current diagnostics from the Problems panel (all sources) for the
 * active editor — or every open editor when none is focused — formatted as
 * plain text suitable for the backend's log parser.
 */
export function collectProblemText(target?: vscode.Uri): string {
  const entries: [vscode.Uri, readonly vscode.Diagnostic[]][] = [];
  if (target) {
    const diagnostics = vscode.languages.getDiagnostics(target);
    if (diagnostics.length > 0) {
      entries.push([target, diagnostics]);
    }
  } else {
    // No-argument getDiagnostics() returns [uri, diagnostics] pairs directly.
    for (const [uri, diagnostics] of vscode.languages.getDiagnostics()) {
      if (uri.scheme === 'file' && diagnostics.length > 0) {
        entries.push([uri, diagnostics]);
      }
    }
  }

  if (entries.length === 0) {
    return '';
  }

  const parts: string[] = [];
  for (const [uri, diagnostics] of entries) {
    parts.push(`--- Problems for ${uri.fsPath} ---`);
    for (const d of diagnostics.slice(0, 20)) {
      const severity =
        d.severity === vscode.DiagnosticSeverity.Error
          ? 'error'
          : d.severity === vscode.DiagnosticSeverity.Warning
            ? 'warning'
            : 'note';
      const message = d.message.split('\n')[0];
      // Emit a shape the Traceback parser recognizes (Node-style location
      // line plus an exception-like header), e.g.:
      //   TypeError: x is not a function
      //   at /path/file.js:10:3
      parts.push(`${severity}: ${d.source ? d.source + ': ' : ''}${message}`);
      parts.push(`at ${uri.fsPath}:${d.range.start.line + 1}:${d.range.start.character + 1}`);
    }
  }
  return parts.join('\n');
}