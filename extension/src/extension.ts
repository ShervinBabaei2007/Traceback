/**
 * Traceback extension entry point.
 *
 * Wires the backend client, diagnostics, analyzer, and sidebar together and
 * registers all commands. Activation is lightweight: no network calls happen
 * until the user interacts or the connection indicator's first ping runs.
 */
import * as vscode from 'vscode';
import { Analyzer, readConfig, type AnalyzeOutcome } from './analyzer';
import { BackendClient } from './backend';
import { TracebackDiagnostics, collectProblemText } from './diagnostics';
import { DEMO_URL, WALKTHROUGH_ID } from './links';
import { SidebarProvider, analyzeWithFeedback, openFileAt } from './sidebar';

let statusBar: vscode.StatusBarItem | undefined;
let healthTimer: NodeJS.Timeout | undefined;

function updateStatusBar(backendOk: boolean | null): void {
  if (!statusBar) {
    return;
  }
  if (!readConfig().showStatusBar) {
    statusBar.hide();
    return;
  }
  statusBar.show();
  switch (backendOk) {
    case true:
      statusBar.text = '$(bug) Traceback: connected';
      statusBar.tooltip = 'Traceback backend is reachable. Click to open the sidebar.';
      break;
    case false:
      statusBar.text = '$(bug) Traceback: offline';
      statusBar.tooltip = 'Traceback backend is unreachable. Click to open setup help.';
      break;
    default:
      statusBar.text = '$(bug) Traceback';
      statusBar.tooltip = 'Traceback — checking backend connection…';
  }
}

async function startHealthMonitor(
  sidebar: SidebarProvider,
  disposables: vscode.Disposable[]
): Promise<void> {
  const ping = async (): Promise<void> => {
    const ok = await sidebar.pushConnection();
    updateStatusBar(ok);
  };
  await ping();
  healthTimer = setInterval(() => void ping(), 60_000);
  disposables.push(new vscode.Disposable(() => clearInterval(healthTimer)));
}

export function activate(context: vscode.ExtensionContext): void {
  const backend = new BackendClient(() => readConfig().backendUrl);
  const diagnostics = new TracebackDiagnostics();
  const analyzer = new Analyzer(backend, diagnostics, () => {
    // Analysis finished (event stored / result cached); nothing else to do
    // here — the sidebar and Problems panel are updated by the caller.
  });
  const sidebar = new SidebarProvider(
    backend,
    analyzer,
    diagnostics,
    (ok) => updateStatusBar(ok)
  );
  // Command-driven analyses render in the sidebar like sidebar-driven ones.
  const showInSidebar = (outcome: AnalyzeOutcome): void => sidebar.showAnalysis(outcome);

  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 90);
  statusBar.command = 'traceback.sidebar.focus';
  context.subscriptions.push(statusBar);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('traceback.sidebar', sidebar, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    diagnostics
  );

  // --- Commands -----------------------------------------------------------

  context.subscriptions.push(
    vscode.commands.registerCommand('traceback.analyzeSelection', async () => {
      const editor = vscode.window.activeTextEditor;
      const selection = editor?.document.getText(editor.selection);
      if (!selection?.trim()) {
        void vscode.window.showInformationMessage(
          'Traceback: select an error message or code first, then run this command.'
        );
        return;
      }
      await analyzeWithFeedback(analyzer, selection, 'Selection', showInSidebar);
    }),

    vscode.commands.registerCommand('traceback.analyzeClipboard', async () => {
      const text = await vscode.env.clipboard.readText();
      if (!text.trim()) {
        void vscode.window.showInformationMessage('Traceback: the clipboard is empty.');
        return;
      }
      await analyzeWithFeedback(analyzer, text, 'Clipboard', showInSidebar);
    }),

    vscode.commands.registerCommand('traceback.analyzeLog', async () => {
      const log = await vscode.window.showInputBox({
        title: 'Paste error log',
        prompt: 'Paste a multi-line stack trace (Enter to insert a newline is not supported; paste and press Ctrl/Cmd+Enter)',
        placeHolder: 'Traceback (most recent call last): ...',
        ignoreFocusOut: true,
        valueSelection: [0, 0],
      });
      if (log?.trim()) {
        await analyzeWithFeedback(analyzer, log, 'Log', showInSidebar);
      }
    }),

    vscode.commands.registerCommand('traceback.analyzeProblems', async () => {
      const editor = vscode.window.activeTextEditor;
      const text = collectProblemText(editor?.document.uri);
      if (!text.trim()) {
        void vscode.window.showInformationMessage(
          'Traceback: no problems found in the Problems panel for open files.'
        );
        return;
      }
      await analyzeWithFeedback(analyzer, text, 'Problems panel', showInSidebar);
    }),

    vscode.commands.registerCommand('traceback.showHistory', async () => {
      await sidebar.reveal();
      sidebar.postHistoryTab();
    }),

    vscode.commands.registerCommand('traceback.checkConnection', async () => {
      const ok = await sidebar.pushConnection();
      updateStatusBar(ok);
      if (ok) {
        void vscode.window.showInformationMessage('Traceback: backend is reachable.');
      } else {
        const choice = await vscode.window.showWarningMessage(
          'Traceback: cannot reach the backend. Start it with ./run-dev.sh, or check the traceback.backendUrl setting.',
          'Open Setup Guide'
        );
        if (choice === 'Open Setup Guide') {
          await vscode.commands.executeCommand('traceback.showSetup');
        }
      }
    }),

    vscode.commands.registerCommand('traceback.openWebApp', async () => {
      const url = readConfig().webAppUrl;
      await vscode.env.openExternal(vscode.Uri.parse(url));
    }),

    vscode.commands.registerCommand('traceback.clearDiagnostics', () => {
      diagnostics.clear();
      void vscode.window.showInformationMessage('Traceback: diagnostics cleared.');
    }),

    vscode.commands.registerCommand('traceback.showSetup', async () => {
      await sidebar.reveal();
      sidebar.showSetup();
    }),

    vscode.commands.registerCommand('traceback.openDemo', async () => {
      await vscode.env.openExternal(vscode.Uri.parse(DEMO_URL));
    }),

    vscode.commands.registerCommand('traceback.openFrame', async (path: string, line: number, column?: number) => {
      await openFileAt(path, line, column);
    })
  );

  // --- Configuration changes ---------------------------------------------

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('traceback.showStatusBar') || e.affectsConfiguration('traceback.backendUrl')) {
        updateStatusBar(null);
        void sidebar.pushConnection().then(updateStatusBar);
      }
    })
  );

  // --- Onboarding ----------------------------------------------------------

  void (async () => {
    await startHealthMonitor(sidebar, context.subscriptions);
    if (!context.globalState.get('traceback.onboarded')) {
      await context.globalState.update('traceback.onboarded', true);
      // First run: open the guided walkthrough — the most discoverable way to
      // learn the setup. If the command is unavailable (e.g. headless tests),
      // fall back to pointing at the sidebar setup guide.
      try {
        await vscode.commands.executeCommand(
          'workbench.action.openWalkthrough',
          WALKTHROUGH_ID,
          false
        );
      } catch {
        const choice = await vscode.window.showInformationMessage(
          'Welcome to Traceback! Analyze errors in plain English with your local backend and AI.',
          'Show Setup Guide',
          'Open Sidebar'
        );
        if (choice === 'Show Setup Guide') {
          await vscode.commands.executeCommand('traceback.showSetup');
        } else if (choice === 'Open Sidebar') {
          await sidebar.reveal();
        }
      }
    }
  })();
}

export function deactivate(): void {
  if (healthTimer) {
    clearInterval(healthTimer);
  }
}