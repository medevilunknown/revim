// Uses the installed VS Code. No downloads and no changes to user settings/workspaces.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
// Independent windows, each with its own project and profile, run two at a time: more of them compete for input and time out. The one that checks the cursor needs the keyboard, so it runs alone at the end. REVIM_HOST_PART runs only one.
const PARTS = ['live', 'together', 'vision', 'project', 'ask', ...(process.platform === 'win32' ? [] : ['work'])];
const waiting = [];
for (const part of process.env.REVIM_HOST_PART ? PARTS.filter(name => name === process.env.REVIM_HOST_PART) : PARTS) waiting.push(part);
let running = 0;
function next() {
  while (waiting.length && (waiting[0] === 'work' ? running === 0 : running < 2)) { running += 1; run(waiting.shift()); }
}
next();
function run(part) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `revim-host-${part}-`));
  const fixture = path.join(root, 'fixture');
  fs.mkdirSync(path.join(fixture, 'src'), { recursive: true });
  fs.mkdirSync(path.join(root, 'user-data', 'User'), { recursive: true });
  fs.writeFileSync(path.join(fixture, '.revim-host-fixture'), 'isolated integration fixture\n');
  fs.writeFileSync(path.join(fixture, 'src/main.ts'), 'export const main = 1;\n');
  fs.writeFileSync(path.join(root, 'user-data', 'User', 'settings.json'), JSON.stringify({ 'security.workspace.trust.enabled': false, 'telemetry.telemetryLevel': 'off', 'workbench.startupEditor': 'none', 'update.mode': 'none', 'extensions.autoUpdate': false }));
  // A stand-in for Claude Code. It asks before it changes a file, and stays silent until it is answered.
  if (part === 'work') {
    fs.mkdirSync(path.join(root, 'bin'));
    fs.writeFileSync(path.join(root, 'bin', 'claude'), `#!${process.execPath}\n${fs.readFileSync(path.join(__dirname, 'claude.cjs'), 'utf8')}`, { mode: 0o755 });
  }
  // On macOS the app itself is started. The "code" command there sometimes kept waiting after the app had ended, and does not pass on how it ended.
  const installed = { darwin: '/Applications/Visual Studio Code.app/Contents/MacOS/Code', win32: path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd'), linux: '/usr/bin/code' };
  const code = process.env.REVIM_VSCODE_PATH || installed[process.platform];
  // Started from a terminal in VS Code, these would make the app run as plain Node or join the open window.
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(ELECTRON_RUN_AS_NODE|VSCODE_)/.test(name)));
  // The runner uses this port to click inside the canvas. It listens on this computer only while the test runs.
  const port = 20000 + Math.floor(Math.random() * 20000);
  console.log(`Host test artifacts: ${root}`);
  // On macOS, a window behind others is not drawn without the next two, and every click waits five seconds. VS Code would take a folder after them as their value, hence "=true".
  const child = spawn(code, [`--remote-debugging-port=${port}`, ...(process.platform === 'darwin' ? ['--disable-backgrounding-occluded-windows=true', '--disable-renderer-backgrounding=true'] : []), fixture, '--new-window', '--wait', '--disable-extensions', '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--use-inmemory-secretstorage', `--user-data-dir=${path.join(root, 'user-data')}`, `--extensions-dir=${path.join(root, 'extensions')}`, `--extensionDevelopmentPath=${path.resolve(__dirname, '..')}`, `--extensionTestsPath=${path.join(__dirname, 'runner.cjs')}`], { stdio: 'inherit', shell: process.platform === 'win32', env: { ...inherited, PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}`, REVIM_DEBUG_PORT: String(port), REVIM_HOST_PART: part, REVIM_HOME: path.join(root, 'revim-home') } });
  const progress = () => { try { return fs.readFileSync(path.join(fixture, 'host-progress.log'), 'utf8').trim().split('\n').slice(-8).join('\n'); } catch { return 'none'; } };
  const timeout = setTimeout(() => { child.kill('SIGTERM'); console.error(`${part}: timed out after 120 seconds. Last steps:\n${progress()}`); process.exitCode = 1; }, 120000);
  child.on('error', error => { clearTimeout(timeout); console.error(error); process.exitCode = 1; });
  child.on('exit', code => {
    clearTimeout(timeout);
    running -= 1; next();
    const result = path.join(fixture, 'host-result.json');
    if (fs.existsSync(result)) {
      const report = JSON.parse(fs.readFileSync(result, 'utf8'));
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed || code !== 0) { process.exitCode = 1; console.error(`${part}: last steps:\n${progress()}`); }
      // The folder made above is only worth keeping when something failed.
      // VS Code may still be writing there, and a leftover folder must not stop the other parts.
      else try { fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (error) { console.log(`${part}: its folder could not be removed: ${error.message}`); }
    } else {
      console.error(`VS Code exited (${code}) without running the host tests.`);
      process.exitCode = 1;
    }
  });
}
