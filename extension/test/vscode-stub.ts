/**
 * Typed access to the runtime `vscode` stub (test/stubs/vscode/index.js).
 *
 * The stub is installed at out-test/node_modules/vscode by
 * scripts/prepare-test-stubs.mjs before `node --test` runs, so the compiled
 * src modules' `require('vscode')` resolves to it. These helpers let tests
 * control the stub's state and assert on its logs.
 */

export interface StubMessage {
  message: string;
  actions: string[];
}

export interface StubCommand {
  name: string;
  args: unknown[];
}

export interface StubState {
  config: Record<string, unknown>;
  workspaceFolders: { uri: { fsPath: string } }[];
  activeTextEditor: unknown;
  diagnostics: Map<string, unknown[]>;
  collections: { name: string; entries: Map<string, unknown[]> }[];
  messages: StubMessage[];
  commands: StubCommand[];
  nextMessageAction: string | undefined;
}

export interface StubApi {
  state: StubState;
  Diagnostic: new (
    range: unknown,
    message: string,
    severity: number
  ) => { range: unknown; message: string; severity: number; source?: string };
  Range: new (
    startLine: number,
    startCharacter: number,
    endLine: number,
    endCharacter: number
  ) => unknown;
  DiagnosticSeverity: { Error: number; Warning: number; Information: number; Hint: number };
  Uri: { file(fsPath: string): { fsPath: string; scheme: string } };
}

export function stubApi(): StubApi {
  return require('vscode') as StubApi;
}

export function stubState(): StubState {
  return stubApi().state;
}

/** Reset all stub state between tests. */
export function resetStub(): void {
  const s = stubState();
  s.config = {};
  s.workspaceFolders = [];
  s.activeTextEditor = undefined;
  s.diagnostics.clear();
  s.collections.length = 0;
  s.messages.length = 0;
  s.commands.length = 0;
  s.nextMessageAction = undefined;
}
