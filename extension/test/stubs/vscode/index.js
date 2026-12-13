/**
 * Runtime stub of the `vscode` API for unit tests.
 *
 * The compiled src modules do `require('vscode')`, which only exists inside
 * a real VS Code host. This stub is copied to `out-test/node_modules/vscode`
 * by scripts/prepare-test-stubs.mjs so Node resolves it during `node --test`.
 *
 * Types still come from the real @types/vscode package; this file only has
 * to provide the runtime shapes the tested modules actually touch.
 *
 * The exported `state` object is the control surface for tests: set config
 * values, workspace folders, and the active editor; inspect recorded
 * messages, commands, and diagnostics.
 */
'use strict';

const state = {
  /** Values returned by workspace.getConfiguration(...).get(key, default). */
  config: {},
  /** Workspace folders as { uri: { fsPath } } objects. */
  workspaceFolders: [],
  /** What window.activeTextEditor returns. */
  activeTextEditor: undefined,
  /** fsPath -> Diagnostic[], shared by collections and getDiagnostics(). */
  diagnostics: new Map(),
  /** Every collection created via languages.createDiagnosticCollection(). */
  collections: [],
  /** Log of show*Message calls. */
  messages: [],
  /** Log of commands.executeCommand calls. */
  commands: [],
  /** What the next show*Message call resolves to (the user's choice). */
  nextMessageAction: undefined,
};

class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
}

class Range {
  constructor(startLine, startCharacter, endLine, endCharacter) {
    this.start = new Position(startLine, startCharacter);
    this.end = new Position(endLine, endCharacter);
  }
}

class Diagnostic {
  constructor(range, message, severity) {
    this.range = range;
    this.message = message;
    this.severity = severity;
    this.source = undefined;
    this.code = undefined;
  }
}

const DiagnosticSeverity = { Error: 0, Warning: 1, Information: 2, Hint: 3 };

const Uri = {
  file(fsPath) {
    return {
      scheme: 'file',
      fsPath,
      path: fsPath,
      toString() {
        return `file://${fsPath}`;
      },
    };
  },
};

const workspace = {
  getConfiguration() {
    return {
      get(key, defaultValue) {
        return state.config[key] !== undefined ? state.config[key] : defaultValue;
      },
    };
  },
  get workspaceFolders() {
    return state.workspaceFolders;
  },
};

const languages = {
  createDiagnosticCollection(name) {
    const collection = {
      name,
      entries: new Map(),
      set(uri, diagnostics) {
        collection.entries.set(uri.fsPath, diagnostics);
        state.diagnostics.set(uri.fsPath, diagnostics);
      },
      clear() {
        // Faithful to real collections: removing our entries from the shared
        // registry too, so getDiagnostics() reflects the clear.
        for (const uri of collection.entries.keys()) {
          state.diagnostics.delete(uri);
        }
        collection.entries.clear();
      },
      delete(uri) {
        collection.entries.delete(uri.fsPath);
        state.diagnostics.delete(uri.fsPath);
      },
      dispose() {
        collection.entries.clear();
      },
    };
    state.collections.push(collection);
    return collection;
  },
  getDiagnostics(target) {
    if (target) {
      return state.diagnostics.get(target.fsPath) ?? [];
    }
    // No-argument form returns [uri, diagnostics] pairs.
    return [...state.diagnostics.entries()].map(([fsPath, diags]) => [Uri.file(fsPath), diags]);
  },
};

function recordMessage(message, actions) {
  state.messages.push({ message, actions });
  return Promise.resolve(state.nextMessageAction);
}

const window = {
  get activeTextEditor() {
    return state.activeTextEditor;
  },
  showErrorMessage(message, ...actions) {
    return recordMessage(message, actions);
  },
  showWarningMessage(message, ...actions) {
    return recordMessage(message, actions);
  },
  showInformationMessage(message, ...actions) {
    return recordMessage(message, actions);
  },
};

const commands = {
  async executeCommand(name, ...args) {
    state.commands.push({ name, args });
  },
};

module.exports = {
  state,
  Position,
  Range,
  Diagnostic,
  DiagnosticSeverity,
  Uri,
  workspace,
  languages,
  window,
  commands,
};
