// Just enough of the VS Code API to run the AI module in plain Node. Tests set `answers` and read `asked`.
const settings = {}, secrets = new Map(), state = new Map();
const answers = [], asked = [];
const uri = fsPath => ({ scheme: "file", fsPath, path: fsPath, toString: () => `file://${fsPath}` });
const reply = (kind, detail) => { asked.push({ kind, detail }); const next = answers.shift(); return Promise.resolve(typeof next === "function" ? next(detail) : next); };
class LanguageModelError extends Error {}
class CancellationTokenSource { token = {}; cancel() {} }
module.exports = {
  answers, asked, settings, secrets, state, LanguageModelError, CancellationTokenSource,
  context: { globalState: { get: key => state.get(`global:${key}`), update: async (key, value) => { state.set(`global:${key}`, value); } }, globalStorageUri: uri(require("node:path").join(require("node:os").tmpdir(), "revim-ai-storage")), secrets: { get: async key => secrets.get(key), store: async (key, value) => { secrets.set(key, value); }, delete: async key => { secrets.delete(key); } }, workspaceState: { get: key => state.get(key), update: async (key, value) => { state.set(key, value); } } },
  ConfigurationTarget: { Global: 1 }, ProgressLocation: { Notification: 15 },
  Uri: { file: uri, joinPath: (base, ...parts) => uri(require("node:path").join(base.fsPath, ...parts)) },
  lm: { selectChatModels: async () => [] },
  workspace: {
    isTrusted: true,
    fs: { readFile: async file => require("node:fs/promises").readFile(file.fsPath) },
    openTextDocument: async options => options,
    getConfiguration: () => ({ inspect: key => ({ globalValue: settings[key], workspaceValue: settings[`workspace.${key}`] }), update: async (key, value) => { settings[key] = value; } })
  },
  window: {
    createTerminal: options => ({ show() {}, sendText: (text, run = true) => asked.push({ kind: "terminal", detail: { ...options, text, run } }) }),
    showQuickPick: (items, options) => reply("pick", { items, ...options }), showInputBox: options => reply("input", options),
    showWarningMessage: (message, options) => reply("consent", { message, ...options }), showErrorMessage: message => { asked.push({ kind: "error", detail: message }); return Promise.resolve(); },
    showInformationMessage: () => Promise.resolve(), showTextDocument: document => { asked.push({ kind: "preview", detail: document.content }); return Promise.resolve(); },
    withProgress: (_options, work) => work()
  }
};
