/**
 * Analysis orchestration: text → backend event → AI job → result.
 *
 * Every analysis starts from an explicit user action (command, context
 * menu, or sidebar button). The extension never sends workspace contents
 * automatically and never executes anything the AI suggests.
 */
import * as vscode from 'vscode';
import {
  Analysis,
  AnalysisMode,
  BackendClient,
  BackendUnavailableError,
  CreateEventResult,
  pollJob,
} from './backend';
import { TracebackDiagnostics } from './diagnostics';

export interface AnalyzeOutcome {
  created: CreateEventResult;
  job?: { status: string; result: Analysis | null; error: string | null };
  diagnosticsPublished: number;
}

export interface AnalyzeOptions {
  mode?: AnalysisMode;
  /** Explicit opt-in source code to attach (user ticked a box or setting). */
  sourceCode?: string;
  filename?: string;
  /** Publish results into the Problems panel (default true). */
  publishDiagnostics?: boolean;
}

/** Read the effective configuration values in one place. */
export function readConfig() {
  const config = vscode.workspace.getConfiguration('traceback');
  return {
    backendUrl: config.get<string>('backendUrl', 'http://127.0.0.1:8000'),
    webAppUrl: config.get<string>('webAppUrl', 'http://localhost:5173'),
    mode: (config.get<AnalysisMode>('explanationMode', 'beginner') ?? 'beginner') as AnalysisMode,
    attachCurrentFileSource: config.get<boolean>('attachCurrentFileSource', false),
    showStatusBar: config.get<boolean>('showStatusBar', true),
  };
}

/**
 * Source code attachment is opt-in in two ways: the global setting, or the
 * per-analysis checkbox in the sidebar. When neither is on, nothing but the
 * error text itself is sent.
 */
export function resolveSourceCode(options: AnalyzeOptions): string | undefined {
  if (options.sourceCode) {
    return options.sourceCode.slice(0, 20_000);
  }
  const config = readConfig();
  if (config.attachCurrentFileSource) {
    const editor = vscode.window.activeTextEditor;
    if (editor && editor.document.uri.scheme === 'file') {
      return editor.document.getText().slice(0, 20_000);
    }
  }
  return undefined;
}

export class Analyzer {
  constructor(
    private readonly backend: BackendClient,
    private readonly diagnostics: TracebackDiagnostics,
    private readonly onStateChanged: () => void
  ) {}

  /**
   * Analyze raw error text end to end. Throws BackendUnavailableError with
   * a friendly message when the backend cannot be reached.
   */
  async analyzeText(text: string, options: AnalyzeOptions = {}): Promise<AnalyzeOutcome> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error('There is no error text to analyze. Select an error message first.');
    }
    if (trimmed.length > 500_000) {
      throw new Error('That text is too large to analyze (limit: 500,000 characters).');
    }

    const mode = options.mode ?? readConfig().mode;
    const created = await this.backend.createEvent(trimmed, {
      filename: options.filename,
      sourceCode: resolveSourceCode(options),
    });

    // Start the AI/baseline analysis job and wait for it. The backend falls
    // back to a deterministic explanation when the AI server is offline, so
    // the user always gets an answer.
    let job: { status: string; result: Analysis | null; error: string | null } | undefined;
    try {
      const started = await this.backend.analyzeGroup(created.event.fingerprint, mode);
      const finished = await pollJob(this.backend, started.job_id);
      job = { status: finished.status, result: finished.result, error: finished.error };
    } catch (err) {
      if (err instanceof BackendUnavailableError) {
        // The event was still stored; show what we have.
        throw err;
      }
      throw err;
    }

    let diagnosticsPublished = 0;
    if (options.publishDiagnostics !== false) {
      diagnosticsPublished = this.diagnostics.publish(
        created.event,
        job?.result ?? created.event.analysis
      );
    }

    this.onStateChanged();
    return { created, job, diagnosticsPublished };
  }
}

/** Show a friendly error and, when the backend is down, offer setup help. */
export async function reportAnalysisError(err: unknown): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  if (err instanceof BackendUnavailableError) {
    const choice = await vscode.window.showErrorMessage(
      `Traceback: ${message}`,
      'Open Setup Guide',
      'Check Connection'
    );
    if (choice === 'Open Setup Guide') {
      await vscode.commands.executeCommand('traceback.showSetup');
    } else if (choice === 'Check Connection') {
      await vscode.commands.executeCommand('traceback.checkConnection');
    }
  } else {
    void vscode.window.showErrorMessage(`Traceback: ${message}`);
  }
}