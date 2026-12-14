/**
 * Sidebar webview provider.
 *
 * Owns the webview lifecycle and translates webview messages into backend
 * calls. The webview itself (webviewHtml.ts) is pure rendering; all logic
 * lives here so it can be reasoned about and tested on the extension side.
 */
import * as crypto from 'crypto';
import * as vscode from 'vscode';
import { Analyzer, readConfig, reportAnalysisError, type AnalyzeOutcome } from './analyzer';
import { BackendClient, BackendUnavailableError } from './backend';
import { TracebackDiagnostics } from './diagnostics';
import { DEMO_URL, README_URL, WALKTHROUGH_ID } from './links';
import { resolveFramePath } from './paths';
import { buildSidebarHtml } from './webviewHtml';

type WebviewMessage =
  | { type: 'ready' }
  | { type: 'analyze'; text: string; mode?: 'beginner' | 'advanced'; attachSource?: boolean }
  | { type: 'analyzeEvent'; id: number }
  | { type: 'checkConnection' }
  | { type: 'loadHistory' }
  | { type: 'openFile'; path: string; line: number; column?: number }
  | { type: 'openWebApp' }
  | { type: 'openReadme' }
  | { type: 'openDemo' }
  | { type: 'openWalkthrough' }
  | { type: 'clearDiagnostics' }
  | { type: 'recordProgress'; kind: string; detail?: Record<string, unknown> };

/**
 * Learning-event kinds the webview may report, mirroring the backend's
 * ProgressRequest pattern. Anything else is ignored so the extension host
 * never writes arbitrary rows into the learning database.
 */
const PROGRESS_KINDS = new Set([
  'analyzed',
  'hint_revealed',
  'glossary_viewed',
  'example_completed',
  'exercise_completed',
  'mode_changed',
  'guided_started',
  'guided_attempt_submitted',
  'guided_solution_revealed',
  'guided_skipped',
]);

export class SidebarProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | null = null;
  private lastBackendOk: boolean | null = null;
  private lastAi: { available: boolean; model_in_use: string } | null = null;

  constructor(
    private readonly backend: BackendClient,
    private readonly analyzer: Analyzer,
    private readonly diagnostics: TracebackDiagnostics,
    private readonly onConnectionChange: (ok: boolean | null) => void
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true };
    const nonce = crypto.randomBytes(16).toString('hex');
    view.webview.html = buildSidebarHtml(nonce, (p) =>
      view.webview.asWebviewUri(vscode.Uri.file(p)).toString()
    );

    view.webview.onDidReceiveMessage((message: WebviewMessage) => {
      void this.handleMessage(message);
    });

    // Prime the UI with whatever we already know, then refresh live.
    void this.pushConnection();
  }

  /** Refresh connection badges and push them into the webview if visible. */
  async pushConnection(): Promise<boolean | null> {
    const [backendOk, ai] = await Promise.all([
      this.backend.health(),
      this.backend.aiHealth(),
    ]);
    this.lastBackendOk = backendOk;
    this.lastAi = { available: ai.available, model_in_use: ai.model_in_use };
    this.onConnectionChange(backendOk);
    this.post({ type: 'connection', backendOk, ai: this.lastAi });
    return backendOk;
  }

  /** Focus the sidebar and its input (used by commands and errors). */
  async reveal(): Promise<void> {
    await vscode.commands.executeCommand('traceback.sidebar.focus');
  }

  /** Switch the webview to the History tab. */
  postHistoryTab(): void {
    this.post({ type: 'tab', tab: 'history' });
  }

  /** Switch the webview to the Analyze tab and focus the input. */
  showSetup(): void {
    this.post({ type: 'tab', tab: 'analyze' });
    this.post({ type: 'focusInput' });
  }

  /**
   * Show the result of a command-driven analysis (Analyze Selection,
   * Clipboard, Log, or Problems panel) in the webview, so the notification
   * "Results are in the sidebar" is actually true.
   */
  showAnalysis(outcome: AnalyzeOutcome): void {
    this.post({
      type: 'analysis',
      event: withResolvedFrames(outcome.created.event),
      analysis: outcome.job?.result ?? outcome.created.event.analysis,
      duplicate_of_existing: outcome.created.duplicate_of_existing,
      diagnosticsPublished: outcome.diagnosticsPublished,
    });
  }

  private post(message: Record<string, unknown>): void {
    void this.view?.webview.postMessage(message);
  }

  private async handleMessage(message: WebviewMessage): Promise<void> {
    switch (message.type) {
      case 'ready': {
        const config = readConfig();
        this.post({
          type: 'init',
          backendOk: this.lastBackendOk,
          ai: this.lastAi,
          mode: config.mode,
        });
        break;
      }
      case 'analyze': {
        const outcome = await this.runAnalysis(
          message.text,
          message.mode,
          message.attachSource
        );
        if (outcome) {
          this.post({
            type: 'analysis',
            event: withResolvedFrames(outcome.created.event),
            analysis: outcome.job?.result ?? outcome.created.event.analysis,
            duplicate_of_existing: outcome.created.duplicate_of_existing,
            diagnosticsPublished: outcome.diagnosticsPublished,
          });
        }
        break;
      }
      case 'analyzeEvent': {
        await this.loadAndShowEvent(message.id);
        break;
      }
      case 'checkConnection': {
        await this.pushConnection();
        break;
      }
      case 'loadHistory': {
        try {
          const payload = await this.backend.listEvents(30);
          this.post({
            type: 'history',
            total: payload.total,
            events: payload.events.map((ev) => ({
              id: ev.id,
              exception_type: ev.exception_type,
              message: ev.message,
              language: ev.language,
              category: ev.category,
              status: ev.status,
              created_at: ev.created_at,
            })),
          });
        } catch (err) {
          this.post({ type: 'error', message: errMessage(err) });
        }
        break;
      }
      case 'openFile': {
        await openFileAt(message.path, message.line, message.column);
        break;
      }
      case 'openWebApp': {
        await vscode.commands.executeCommand('traceback.openWebApp');
        break;
      }
      case 'openReadme': {
        await vscode.env.openExternal(vscode.Uri.parse(README_URL));
        break;
      }
      case 'openDemo': {
        await vscode.env.openExternal(vscode.Uri.parse(DEMO_URL));
        break;
      }
      case 'openWalkthrough': {
        await vscode.commands.executeCommand('workbench.action.openWalkthrough', WALKTHROUGH_ID, false);
        break;
      }
      case 'clearDiagnostics': {
        this.diagnostics.clear();
        break;
      }
      case 'recordProgress': {
        // Persist one learning interaction. Best-effort: a failing backend
        // must never surface as an analysis error.
        if (PROGRESS_KINDS.has(message.kind)) {
          const detail =
            message.detail && typeof message.detail === 'object' ? message.detail : undefined;
          try {
            await this.backend.recordProgress(message.kind, detail);
          } catch {
            // Learning statistics are optional; ignore failures silently.
          }
        }
        break;
      }
    }
  }

  private async runAnalysis(
    text: string,
    mode?: 'beginner' | 'advanced',
    attachSource?: boolean
  ): Promise<Awaited<ReturnType<Analyzer['analyzeText']>> | null> {
    this.post({ type: 'busy', busy: true });
    try {
      const outcome = await this.analyzer.analyzeText(text, {
        mode,
        sourceCode: attachSource
          ? vscode.window.activeTextEditor?.document.getText().slice(0, 20_000)
          : undefined,
        publishDiagnostics: true,
      });
      return outcome;
    } catch (err) {
      this.post({ type: 'error', message: errMessage(err) });
      if (err instanceof BackendUnavailableError) {
        this.onConnectionChange(false);
      }
      return null;
    } finally {
      this.post({ type: 'busy', busy: false });
    }
  }

  private async loadAndShowEvent(id: number): Promise<void> {
    this.post({ type: 'busy', busy: true });
    try {
      const event = await this.backend.getEvent(id);
      this.post({
        type: 'analysis',
        event: withResolvedFrames(event),
        analysis: event.analysis,
        duplicate_of_existing: false,
        diagnosticsPublished: 0,
      });
    } catch (err) {
      this.post({ type: 'error', message: errMessage(err) });
    } finally {
      this.post({ type: 'busy', busy: false });
    }
  }
}

/** Annotate frames with a workspace-resolved path when one exists. */
export function withResolvedFrames<T extends { file: string | null }>(event: {
  frames: T[];
}): { frames: (T & { resolved: string | null })[] } {
  const roots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
  return {
    frames: event.frames.map((frame) => ({
      ...frame,
      resolved: resolveFramePath(frame.file, roots),
    })),
  };
}

/** Open a file at a specific line/column, with a friendly fallback. */
export async function openFileAt(
  filePath: string,
  line: number,
  column?: number
): Promise<void> {
  try {
    const uri = vscode.Uri.file(filePath);
    const doc = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(doc, {
      viewColumn: vscode.ViewColumn.Beside,
      preserveFocus: false,
    });
    const position = new vscode.Position(Math.max(0, line - 1), Math.max(0, (column ?? 1) - 1));
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenter);
    editor.selection = new vscode.Selection(position, position);
  } catch {
    void vscode.window.showWarningMessage(
      `Traceback could not open ${filePath}. It may no longer exist on disk.`
    );
  }
}

export function errMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

/** Convenience used by commands: analyze text through the Analyzer. */
export async function analyzeWithFeedback(
  analyzer: Analyzer,
  text: string,
  source: string,
  onOutcome?: (outcome: AnalyzeOutcome) => void
): Promise<boolean> {
  try {
    const outcome = await analyzer.analyzeText(text, { publishDiagnostics: true });
    onOutcome?.(outcome);
    const published = outcome.diagnosticsPublished;
    const where =
      published > 0
        ? `Results are in the sidebar and the Problems panel (${published} diagnostic${published === 1 ? '' : 's'} published).`
        : 'Results are in the Traceback sidebar.';
    void vscode.window.showInformationMessage(`Traceback: ${source} analyzed. ${where}`, 'Show sidebar').then((choice) => {
      if (choice === 'Show sidebar') {
        void vscode.commands.executeCommand('traceback.sidebar.focus');
      }
    });
    return true;
  } catch (err) {
    await reportAnalysisError(err);
    return false;
  }
}