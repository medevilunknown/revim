// Runs inside the real VS Code extension host via --extensionTestsPath.
const vscode = require('vscode');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { appendFileSync } = require('node:fs');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');

let note = () => {};
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
/** Waits until something is so. The machines of GitHub sometimes need far longer than a Mac, and waiting costs nothing when all is well. */
async function eventually(predicate, label, timeout = 30000) {
  const start = Date.now();
  note(`waiting: ${label}`);
  while (Date.now() - start < timeout) {
    if (await predicate()) return;
    await delay(100);
  }
  throw new Error(`Timed out: ${label}`);
}

/** Runs code in, and sends real mouse input to, the Revim canvas through the editor's own debugging port. */
async function canvas(use) {
  note('canvas');
  const targets = await (await fetch(`http://127.0.0.1:${process.env.REVIM_DEBUG_PORT}/json`)).json();
  for (const target of targets.filter(item => item.type === 'iframe')) {
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; setTimeout(() => reject(new Error('The canvas debugger did not open')), 8000).unref(); });
    const waiting = new Map(), contexts = [];
    let id = 0;
    socket.onmessage = event => { const message = JSON.parse(event.data); if (message.id) waiting.get(message.id)(message); else if (message.method === 'Runtime.executionContextCreated') contexts.push(message.params.context.id); };
    // A call that is never answered must fail the test with its name, not hang it.
    const send = (method, params = {}) => { note(`  ${method} ${JSON.stringify(params).slice(0, 120)}`); return new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error(`No answer to ${method} ${JSON.stringify(params).slice(0, 200)}`)), 8000); waiting.set(++id, message => { clearTimeout(timer); resolve(message); }); socket.send(JSON.stringify({ id, method, params })); }); };
    try {
      await send('Runtime.enable'); await delay(100);
      for (const contextId of contexts) {
        const evaluate = async body => { const { result } = await send('Runtime.evaluate', { expression: `(() => { ${body} })()`, contextId, returnByValue: true }); if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description); return result?.result?.value; };
        if (!await evaluate(`return Boolean(document.getElementById('revim'))`)) continue;
        const mouse = (type, x, y, pressed = true) => send('Input.dispatchMouseEvent', { type, x, y, button: pressed ? 'left' : 'none', buttons: pressed && type !== 'mouseReleased' ? 1 : 0, clickCount: 1 });
        // A panel may be drawn again at any moment, so what is pressed is looked up each time: by its selector, or a button by its words.
        const find = target => typeof target === 'string' ? `document.querySelector(${JSON.stringify(target)})` : `[...document.querySelectorAll(${JSON.stringify(`${target.scope} button`)})].find(button => button.textContent.trim() === ${JSON.stringify(target.text)})`;
        const centre = target => evaluate(`const item = ${find(target)}; if (!item) return null; ${typeof target === 'string' ? '' : "item.scrollIntoView({ block: 'center' }); "}const box = item.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 24) };`);
        const press = async (selector, dx = 0, dy = 0) => {
          const name = typeof selector === 'string' ? selector : `the "${selector.text}" button`;
          // A live update may be moving things, so the pointer goes where the target stays.
          let at = await centre(selector);
          for (let tries = 0; tries < 20; tries += 1) { const before = at; await delay(60); at = await centre(selector); if (before && at && before.x === at.x && before.y === at.y) break; }
          assert.ok(at, `${name} is on the canvas`);
          const cover = await evaluate(`const item = ${find(selector)}, top = document.elementFromPoint(${at.x}, ${at.y}); return item?.contains(top) ? '' : (top?.className || top?.tagName || 'nothing') + ' in a view ' + innerWidth + ' px wide';`);
          assert.equal(cover, '', `${name} can be clicked, but something is on top of it`);
          await mouse('mouseMoved', at.x, at.y, false); await mouse('mousePressed', at.x, at.y);
          for (let step = 1; dx || dy ? step <= 5 : false; step += 1) await mouse('mouseMoved', at.x + dx * step / 5, at.y + dy * step / 5);
          await mouse('mouseReleased', at.x + dx, at.y + dy); await delay(150);
        };
        return await use({ evaluate, press, send });
      }
    } finally { socket.close(); }
  }
  throw new Error('The Revim canvas was not found');
}

exports.run = async () => {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder && path.basename(folder.uri.fsPath) === 'fixture', 'Use the isolated test fixture launcher');
  assert.ok(await fs.stat(path.join(folder.uri.fsPath, '.revim-host-fixture')));
  const started = Date.now(), checks = { list: [], push(text) { this.list.push(text); note(text); } };
  note = text => appendFileSync(path.join(folder.uri.fsPath, 'host-progress.log'), `${((Date.now() - started) / 1000).toFixed(1)} s  ${text}\n`);
  const resultPath = path.join(folder.uri.fsPath, 'host-result.json');
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: folder.uri.fsPath, stdio: 'pipe' });
  const write = (name, content) => vscode.workspace.fs.writeFile(vscode.Uri.joinPath(folder.uri, name), Buffer.from(content));
  try {
    const extension = vscode.extensions.getExtension('revim.revim-vscode');
    assert.ok(extension, 'Development extension is installed');
    await extension.activate();
    assert.ok(vscode.workspace.isTrusted, 'Isolated fixture must be trusted');
    await vscode.commands.executeCommand('workbench.action.closeSidebar');
    await vscode.commands.executeCommand('revim.analyzeWorkspace');
    const architectureUri = vscode.Uri.joinPath(folder.uri, 'architecture.revim');
    const document = await vscode.workspace.openTextDocument(architectureUri);
    const graph = () => JSON.parse(document.getText());
    assert.ok(graph().nodes.some(node => node.id === 'file:src/main.ts'));
    checks.push('Real analyzeWorkspace command creates architecture document');
    await vscode.commands.executeCommand('vscode.openWith', architectureUri, 'revim.visualDocument');
    await eventually(() => vscode.window.tabGroups.all.some(group => group.tabs.some(tab => tab.input?.viewType === 'revim.visualDocument')), 'custom editor tab');
    checks.push('Custom editor opens in actual VS Code host');
    await delay(1500);
    assert.equal(document.isDirty, false, 'Opening a document must not modify it');
    checks.push('Opening the visual editor leaves the document unmodified');
    const main = '[data-node-id="file:src/main.ts"]';
    // The file sits inside a group, so the group is opened first.
    async function reveal({ evaluate, press }) {
      if (await evaluate(`return Boolean(document.querySelector('${main}'))`)) return;
      const group = await evaluate(`return document.querySelector('.stage [data-node-id]').dataset.nodeId`);
      await press(`[data-node-id="${group}"]`);
      await evaluate(`document.querySelector('[data-node-id="${group}"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
      await delay(300);
    }
    await eventually(async () => { try { return await canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('.stage [data-node-id]') && document.querySelector('[aria-label^="Vision"]'))`)); } catch { return false; } }, 'the canvas is ready');
    const checksOf = { live: liveChecks, together: togetherChecks, vision: visionChecks, project: projectChecks, ask: askChecks, work: workChecks };
    await checksOf[process.env.REVIM_HOST_PART]();
    const commands = await vscode.commands.getCommands(true);
    for (const name of ['connectAgent', 'chooseAi', 'forgetAi', 'showResources']) assert.ok(commands.includes(`revim.${name}`));
    await fs.writeFile(resultPath, JSON.stringify({ passed: true, version: vscode.version, checks: checks.list }, null, 2));
    console.log('REVIM HOST TEST PASS', checks.list.length);

    // Typing goes through real key input, and is checked, because a field may lose the focus meanwhile.
    async function landed(evaluate, selector, text) { const { value, active, focused } = await evaluate(`const item = document.querySelector(${JSON.stringify(selector)}); return { value: item.value, active: document.activeElement === item, focused: document.hasFocus() }`); assert.ok(value.includes(text), `the text typed into ${selector} is there (it holds "${value}", active ${active}, window focused ${focused})`); }
    // Another test window can take the keyboard between the click and the text, so the click is repeated when the cursor did not stay.
    async function type({ press, send, evaluate }, selector, text) {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: 'center' })`); await press(selector);
        if (await evaluate(`return document.activeElement === document.querySelector(${JSON.stringify(selector)})`)) break;
      }
      await send('Input.insertText', { text }); await landed(evaluate, selector, text);
    }
    function pressText({ press }, scope, text) { return press({ scope, text }); }

    async function liveChecks() {
    const initial = graph();
    const sourceNode = initial.nodes.find(node => node.id === 'file:src/main.ts');
    sourceNode.position = { x: 733, y: 219 };
    initial.annotations.push({ id: 'manual-host-note', text: 'preserved during live updates' });
    const edit = new vscode.WorkspaceEdit();
    edit.replace(architectureUri, new vscode.Range(0, 0, document.lineCount, 0), JSON.stringify(initial, null, 2));
    assert.ok(await vscode.workspace.applyEdit(edit));
    await document.save();
    await write('src/helper.ts', 'export const helper = 42;\n');
    await write('src/main.ts', 'import { helper } from "./helper";\nexport const main = helper;\n');
    await eventually(() => graph().nodes.some(node => node.id === 'file:src/helper.ts') && graph().relationships.some(edge => edge.source === 'file:src/main.ts' && edge.target === 'file:src/helper.ts'), 'watcher adds source and import');
    assert.deepEqual(graph().nodes.find(node => node.id === 'file:src/main.ts').position, { x: 733, y: 219 });
    assert.equal(graph().annotations[0].id, 'manual-host-note');
    checks.push('Live saved-source add/import updates preserve layout and annotation');
    const lastValid = document.getText();
    await write('engine/lib.rs', 'mod store;\n'); await write('engine/store.rs', 'pub struct Store<\'a>(&\'a str);\n');
    await eventually(() => graph().relationships.some(edge => edge.source === 'file:engine/lib.rs' && edge.target === 'file:engine/store.rs'), 'a language read from its description appears live');
    await vscode.workspace.fs.delete(vscode.Uri.joinPath(folder.uri, 'engine'), { recursive: true });
    await eventually(() => !graph().nodes.some(node => node.id === 'file:engine/lib.rs'), 'a deleted folder leaves the map');
    await write('src/main.ts', 'import { from "./helper";');
    await delay(2500);
    assert.equal(document.getText(), lastValid, 'Invalid source must preserve last graph');
    checks.push('Invalid source preserves last valid architecture');
    await write('src/main.ts', 'export const main = 1;\n');
    await vscode.workspace.fs.delete(vscode.Uri.joinPath(folder.uri, 'src/helper.ts'));
    await eventually(() => !graph().nodes.some(node => node.id === 'file:src/helper.ts'), 'watcher removes deleted source');
    assert.deepEqual(graph().nodes.find(node => node.id === 'file:src/main.ts').position, { x: 733, y: 219 });
    checks.push('Live deletion removes stale source and preserves existing position');
    await eventually(() => !document.isDirty, 'live updates are saved, so an agent never meets unsaved text');
    // Many changes in a row overlap with saving; the last one must be saved too.
    for (let index = 0; index < 12; index += 1) { await write('src/burst.ts', `export const burst${index} = ${index};\n`); await delay(index % 3 * 220); }
    await eventually(() => document.getText().includes('burst11') && !document.isDirty, 'a burst of changes ends up saved');
    await vscode.workspace.fs.delete(vscode.Uri.joinPath(folder.uri, 'src/burst.ts'));
    await eventually(() => !graph().nodes.some(node => node.id === 'file:src/burst.ts') && !document.isDirty, 'burst file removed and saved');
    checks.push('Overlapping live updates all end up saved');

    const position = () => graph().nodes.find(node => node.id === 'file:src/main.ts').position;
    await canvas(async ({ evaluate, press }) => {
      await reveal({ evaluate, press });
      await press(main);
      assert.match(await evaluate(`return document.querySelector('.inspector h2').textContent`), /main/i);
      assert.ok(await evaluate(`return Boolean(document.querySelector('.ask-form textarea'))`));
    });
    checks.push('Clicking a card with the mouse shows it in the inspector');
    const before = position();
    await canvas(({ press }) => press(main, 90, 60));
    await eventually(() => position().x !== before.x, 'dragged position reaches the document');
    await eventually(() => !document.isDirty, 'canvas change is saved');
    checks.push('Dragging a card moves it in the document and saves it');
    await write('src/later.ts', 'export const later = 1;\n');
    await eventually(() => graph().nodes.some(node => node.id === 'file:src/later.ts'), 'a live update after the drag');
    await delay(400);
    await canvas(({ press }) => press('[aria-label="Undo canvas change"]'));
    await eventually(() => position().x === before.x && position().y === before.y, 'undo restores the position');
    assert.ok(graph().nodes.some(node => node.id === 'file:src/later.ts'), 'undo keeps what the live update added');
    checks.push('Canvas undo still works after a live update, and keeps that update');

    const agent = (...args) => execFileSync(process.execPath, [path.join(__dirname, '..', 'out', 'revim.cjs'), ...args], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' });
    await write('edits.json', JSON.stringify([{ op: 'update_node', id: 'file:src/main.ts', title: 'Renamed by an agent' }]));
    agent('edit', path.join(folder.uri.fsPath, 'edits.json'), folder.uri.fsPath);
    await eventually(() => canvas(({ evaluate }) => evaluate(`return document.querySelector('.stage').textContent.includes('Renamed by an agent')`)), 'agent edit appears on the canvas');
    checks.push('An edit made outside VS Code by the agent server appears on the open canvas');
    // Flutter links each app to a shared cache of plugins. VS Code follows such links, and thousands of files behind them are not this project's.
    const beyond = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'revim-beyond-')), link = path.join(folder.uri.fsPath, 'linked');
    try {
      for (let at = 0; at < 5100; at += 100) await Promise.all(Array.from({ length: 100 }, (_, more) => fs.writeFile(path.join(beyond, `f${at + more}.ts`), `export const f${at + more} = 1;\n`)));
      for (let at = 0; at < 1100; at += 100) await Promise.all(Array.from({ length: 100 }, async (_, more) => { const place = path.join(beyond, `p${at + more}`); await fs.mkdir(place); await fs.writeFile(path.join(place, 'package.json'), '{}'); }));
      await fs.symlink(beyond, link, 'junction');
      const said = () => canvas(({ evaluate }) => evaluate(`return document.querySelector('.status').textContent`));
      await write('src/beside.ts', 'export const beside = 1;\n');
      await eventually(() => graph().nodes.some(node => node.id === 'file:src/beside.ts'), `live updates go on beside a link out of the folder: ${await said()}`);
      assert.match(await said(), /^Up to date/); assert.ok(!graph().nodes.some(node => node.id.startsWith('file:linked/')), 'nothing behind the link is on the map');
      checks.push('A link to thousands of files outside the project does not pause live updates');
    } finally { await fs.rm(link, { force: true }); await fs.rm(beyond, { recursive: true, force: true }); await fs.rm(path.join(folder.uri.fsPath, 'src/beside.ts'), { force: true }); }
    await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(folder.uri, '.revim'));
    await write('.revim/explanation.json', JSON.stringify({ protocolVersion: '1.0', title: 'From an agent', steps: [{ id: 'one', text: 'This is the entry point.', certainty: 'inferred', evidenceRefs: [], actions: [{ type: 'focus', nodeIds: ['file:src/main.ts'] }] }] }));
    await eventually(() => canvas(({ evaluate }) => evaluate(`const player = document.querySelector('.player'); return !player.hidden && player.textContent.includes('This is the entry point.')`)), 'explanation plays');
    checks.push('An explanation left by an agent plays on the canvas');

    }
    // Agents edit without a pause while source files change and a person moves a card. Whatever was acknowledged has to be there at the end.
    async function togetherChecks() {
    const cli = path.join(__dirname, '..', 'out', 'revim.cjs'), env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, rounds = Number(process.env.REVIM_ROUNDS || 25);
    await canvas(tools => reveal(tools));
    const run = (name, at) => new Promise(resolve => {
      const child = spawn(process.execPath, [cli, 'edit', '-', folder.uri.fsPath], { env, stdio: ['pipe', 'pipe', 'pipe'] }); let said = '';
      child.stdout.on('data', chunk => { said += chunk; }); child.stderr.on('data', chunk => { said += chunk; });
      child.on('exit', code => { if (code) note(`refused ${name} ${at}: ${said.slice(0, 200)}`); resolve(code === 0); });
      child.stdin.end(JSON.stringify([{ op: 'add_node', kind: 'component', title: `${name} ${at}` }]));
    });
    // The canvas is held still while an agent saves, so the person's next change starts from a map that is older than the file.
    const at = () => graph().nodes.find(node => node.id === 'file:src/main.ts').position ?? {}, home = at();
    await canvas(({ press }) => press(main, 60, 30));
    await eventually(() => at().x !== home.x && !document.isDirty, 'the card moved');
    const [there] = await Promise.all([run('Early', 0), canvas(({ evaluate }) => evaluate(`const until = Date.now() + 5000; while (Date.now() < until); document.querySelector('[aria-label^="Undo"]').click();`))]);
    assert.ok(there, 'the agent saved while the canvas stood still');
    await eventually(() => JSON.stringify(at()) === JSON.stringify(home) && !document.isDirty, 'the move is undone');
    assert.ok(graph().nodes.some(node => node.title === 'Early 0'), 'a change on an older canvas removed what an agent had saved');
    const kept = ['Early 0']; let working = 2;
    const agent = async name => { for (let at = 0; at < rounds; at += 1) if (await run(name, at)) kept.push(`${name} ${at}`); working -= 1; };
    const sources = async () => { for (let at = 0; working; at += 1) { await write('src/busy.ts', `export const busy${at} = ${at};\n`); await delay(700 + at % 4 * 60); } };
    let moved = 0, last;
    const person = async () => { while (working) { const old = position(); try { await canvas(({ press }) => press(main, moved % 2 ? 60 : -60, 30)); await eventually(() => position().x !== old.x, 'the card moved'); last = position(); moved += 1; } catch (error) { note(`drag: ${error.message.slice(0, 160)}`); } await delay(300); } };
    const position = () => graph().nodes.find(node => node.id === 'file:src/main.ts').position ?? {};
    await Promise.all([agent('One'), agent('Two'), sources(), person()]);
    await delay(3000);
    const disk = JSON.parse(await fs.readFile(architectureUri.fsPath, 'utf8')), titles = new Set(disk.nodes.map(node => node.title)), shown = new Set(graph().nodes.map(node => node.title));
    const report = { acknowledged: kept.length, lostOnDisk: kept.filter(item => !titles.has(item)), notShown: kept.filter(item => !shown.has(item)), dirty: document.isDirty, moved, card: last, cardOnDisk: disk.nodes.find(node => node.id === 'file:src/main.ts').position };
    note(`together ${JSON.stringify(report)}`);
    await fs.writeFile(path.join(folder.uri.fsPath, 'together.json'), JSON.stringify(report));
    assert.ok(kept.length > rounds, 'the agents could work');
    assert.deepEqual([report.lostOnDisk, report.notShown, report.dirty], [[], [], false], 'acknowledged work is on disk and on screen');
    assert.deepEqual(report.cardOnDisk, last, 'the last move of the person is kept');
    checks.push(`Agents, live updates and a person work at the same time, and nothing is lost: ${kept.length} of ${rounds * 2 + 1} agent edits accepted and kept, ${moved} moves`);
    }
    async function visionChecks() {
    // The Vision panel: a person writes down the goal, links code, and is the only one who can confirm a result.
    const requirement = () => (graph().requirements ?? [])[0];
    const has = (evaluate, text) => evaluate(`return [...document.querySelectorAll('.requirement button')].some(button => button.textContent.trim() === ${JSON.stringify(text)})`);
    await canvas(async tools => {
      await tools.press('[aria-label^="Vision"]');
      await type(tools, '.vision-goal textarea', 'A tool that prints one number');
      await pressText(tools, '.vision-goal', 'Save vision');
    });
    await eventually(() => graph().vision?.statement === 'A tool that prints one number' && graph().vision.approval === 'approved', 'the typed vision reaches the document as approved');
    await canvas(async tools => {
      await type(tools, '[data-section="vision-add"] input', 'Print the number');
      await type(tools, '[data-section="vision-add"] label:last-of-type textarea', 'It prints 1');
      await pressText(tools, '[data-section="vision-add"]', 'Add requirement');
    });
    await eventually(() => requirement()?.criteria[0]?.text === 'It prints 1', 'the typed requirement reaches the document');
    checks.push('A vision and a requirement typed in the panel are saved');
    await canvas(async tools => {
      await reveal(tools);
      await tools.press('.requirement summary');
      assert.equal(await has(tools.evaluate, 'It works'), false, 'nothing can be confirmed before code is linked');
      await tools.press(main); // The Vision panel stays open while parts are selected.
      await pressText(tools, '.requirement', 'Link main.ts');
    });
    await eventually(() => requirement().nodeIds?.[0] === 'file:src/main.ts', 'the selected part is linked');
    await canvas(tools => pressText(tools, '.requirement', 'It works'));
    await eventually(() => requirement().criteria[0].result === 'passed', 'a person confirms the result');
    await eventually(() => canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('.requirement.state-verified'))`)), 'the panel shows it as confirmed');
    checks.push('Linking the selected part and confirming a result works only once code is linked');
    assert.ok(requirement().signature && requirement().criteria[0].signature && graph().vision.signature, 'what the person approved is signed');
    const gaps = () => execFileSync(process.execPath, [path.join(__dirname, '..', 'out', 'revim.cjs'), 'gaps', folder.uri.fsPath], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' });
    assert.match(gaps(), /^Goal: A tool[^]*Confirmed: Print the number/);
    // An agent writes an approval into the file, and rewords one that is real.
    const genuine = graph(), forged = graph();
    forged.requirements.push({ id: 'forged', title: 'Send the number away', approval: 'approved', requestedBy: 'someone using the editor', criteria: [], signature: genuine.requirements[0].signature });
    forged.vision.statement = 'A tool that prints two numbers';
    await write('architecture.revim', JSON.stringify(forged));
    const shownAs = (id, state) => canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('[data-requirement="${id}"].state-${state}'))`));
    await eventually(() => shownAs('forged', 'missing'), 'the forged requirement appears');
    assert.ok(await canvas(({ evaluate }) => evaluate(`return document.querySelector('[data-requirement="forged"] .unsigned') !== null && document.querySelector('.vision-goal .unsigned') !== null`)), 'both forgeries are shown as not verified');
    // Work on something else must not sign them.
    await canvas(async tools => { await type(tools, '[data-section="vision-add"] input', 'Another'); await pressText(tools, '[data-section="vision-add"]', 'Add requirement'); });
    await eventually(() => graph().requirements.find(item => item.title === 'Another')?.signature, 'the person\'s own requirement is signed');
    assert.equal(graph().requirements.find(item => item.id === 'forged').signature.value, genuine.requirements[0].signature.value, 'the forgery got no signature of its own');
    assert.match(gaps(), /^Goal \(marked as approved, not verified here\)[^]*Send the number away[^\n]*not verified here/);
    // Approving it is the person's decision, and one press is enough.
    await canvas(tools => pressText(tools, '.vision-goal', 'Approve'));
    await eventually(() => canvas(({ evaluate }) => evaluate(`return !document.querySelector('.vision-goal .unsigned')`)), 'the person approves the new wording');
    assert.match(gaps(), /^Goal: A tool that prints two numbers/);
    await write('architecture.revim', JSON.stringify({ ...graph(), requirements: genuine.requirements }));
    await eventually(() => shownAs(genuine.requirements[0].id, 'verified'), 'the real approval still counts');
    checks.push('Approvals are signed; forged and reworded ones are shown as not verified and are never signed by other work');
    await write('src/helper.ts', 'export const helper = 42;\n');
    await write('src/main.ts', 'import { helper } from "./helper";\nexport const main = helper;\n');
    await eventually(() => canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('.requirement.state-recheck'))`)), 'a change in what the code relies on asks for a new check');
    checks.push('Changing what the linked code relies on asks for the result to be checked again');
    // A cost is saved only with its source, and the panel shows both beside the amount.
    // Fields get the focus without a mouse: a window that lies behind another one takes five seconds for each mouse move.
    const fill = async ({ evaluate, send }, selector, text) => { await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`); await send('Input.insertText', { text }); await landed(evaluate, selector, text); };
    await canvas(async tools => {
      await pressText(tools, '[data-section="vision-costs"]', 'Add a cost');
      await fill(tools, '.cost-form input[placeholder^="For example"]', 'Hosting');
      await fill(tools, '.cost-form input[placeholder="25.00"]', '12.50');
      await fill(tools, '.cost-form input[placeholder="USD"]', 'eur');
      await fill(tools, '.cost-form input[placeholder="month"]', 'month');
      await pressText(tools, '.cost-form', 'Add cost');
    });
    await eventually(() => canvas(({ evaluate }) => evaluate(`return /needs its source/.test(document.querySelector('.cost-form .form-error')?.textContent)`)), 'an amount without a source is refused with the reason');
    assert.equal(graph().costs, undefined);
    await canvas(async tools => { await fill(tools, '.cost-form input[placeholder^="https"]', 'https://example.com/pricing'); await pressText(tools, '.cost-form', 'Add cost'); });
    await eventually(() => graph().costs?.[0]?.amount === '12.50' && graph().costs[0].approval === 'approved', 'the typed cost reaches the document');
    const { checkedAt } = graph().costs[0];
    assert.match(checkedAt, /^\d{4}-\d{2}-\d{2}$/);
    await eventually(() => canvas(({ evaluate }) => evaluate(`const cost = document.querySelector('.cost'); return Boolean(cost && ['EUR 12.50 per month', 'Recorded', 'https://example.com/pricing', '${checkedAt}'].every(text => cost.textContent.includes(text)) && cost.querySelector('a[href="https://example.com/pricing"]'))`)), 'the panel shows the amount with its source and date');
    await eventually(() => canvas(({ evaluate }) => evaluate(`return /Recorded: EUR 12\\.50 per month\\. From 1 record\\./.test(document.querySelector('.cost-together')?.textContent)`)), 'the panel shows what adds up');
    // Changing the amount of an old record moves its date to today.
    const old = { ...graph(), costs: [{ ...graph().costs[0], checkedAt: '2026-01-05' }] };
    await write('architecture.revim', JSON.stringify(old));
    await eventually(() => canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('.cost-outdated'))`)), 'an old amount is marked');
    assert.ok(await canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('.cost .requirement-unsigned'))`)), 'a cost changed in the file is no longer shown as approved');
    await canvas(async tools => { await pressText(tools, '.cost', 'Edit'); await fill(tools, '.cost-form input[placeholder="25.00"]', '1'); await pressText(tools, '.cost-form', 'Save and approve'); });
    await eventually(() => graph().costs[0].amount !== '12.50' && graph().costs[0].checkedAt === checkedAt, 'a changed amount gets a new date');
    await eventually(() => canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('.cost') && !document.querySelector('.cost .requirement-unsigned'))`)), 'saving it in the panel approves it');
    checks.push('A cost typed in the panel is refused without a source, and shown with its source and date');
    // A scenario applies typed quantities to a recorded price.
    const video = { ...graph().costs[0], id: 'video', title: 'Video', kind: 'price', amount: '2.00', per: '1,000 minutes' };
    await write('architecture.revim', JSON.stringify({ ...graph(), costs: [{ ...graph().costs[0], amount: '10.00' }, video] }));
    await eventually(() => canvas(({ evaluate }) => evaluate(`return document.querySelectorAll('.cost').length === 2`)), 'a price is on the map');
    for (const id of [graph().costs[0].id, 'video']) {
      await canvas(tools => pressText(tools, `[data-cost="${id}"]`, 'Approve'));
      await eventually(() => canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('[data-cost="${id}"]') && !document.querySelector('[data-cost="${id}"] .requirement-unsigned'))`)), `the cost ${id}, written into the file, counts once a person approves it`);
    }
    await canvas(async tools => {
      await pressText(tools, '[data-section="vision-costs"]', 'Try quantities');
      await fill(tools, '.scenario-form input[name="title"]', 'Launch');
      await fill(tools, '.scenario-form input[name="people"]', '500');
      await fill(tools, '.scenario-form input[name="units"]', 'many');
      await tools.evaluate(`document.querySelector('.scenario-form input[name="each"]').click()`);
      await pressText(tools, '.scenario-form', 'Add scenario');
    });
    await eventually(() => canvas(({ evaluate }) => evaluate(`return /number/.test(document.querySelector('.scenario-form .form-error')?.textContent)`)), 'a quantity that is not a number is refused');
    assert.equal(graph().scenarios, undefined);
    await canvas(async tools => { await tools.evaluate(`document.querySelector('.scenario-form input[name="units"]').value = ''`); await fill(tools, '.scenario-form input[name="units"]', '30'); await pressText(tools, '.scenario-form', 'Add scenario'); });
    await eventually(() => graph().scenarios?.[0]?.uses[0]?.units === '30' && graph().scenarios[0].uses[0].each === true, 'the scenario reaches the document');
    await eventually(() => canvas(({ evaluate }) => evaluate(`const item = document.querySelector('.scenario'); return Boolean(item && ['EUR 40.00 per month', '30 minutes each for 500 people', 'https://example.com/pricing', 'people EUR 30.00'].every(text => item.textContent.includes(text)))`)), 'the panel shows the result with its quantities and sources');
    checks.push('Quantities typed in the panel give what it would cost, with the assumptions and sources beside it');
    // A note about the selected part counts until its code changes, and a person can say that it still holds.
    await canvas(async tools => {
      await pressText(tools, '[data-section="vision-memory"]', 'Remember something');
      await fill(tools, '.memory-form textarea', 'The value is fixed');
      await tools.evaluate(`const kind = document.querySelector('.memory-form select'); kind.value = 'fact'; kind.dispatchEvent(new Event('change', { bubbles: true }))`);
      await pressText(tools, '.memory-form', 'Remember this');
    });
    await eventually(() => graph().memory?.[0]?.nodeIds?.[0] === 'file:src/main.ts' && graph().memory[0].approval === 'approved', 'the note reaches the document with the selected part');
    const note = text => eventually(() => canvas(({ evaluate }) => evaluate(`return document.querySelector('.memory .badge')?.textContent === ${JSON.stringify(text)}`)), `the note says ${text}`);
    await note('Counts');
    await write('src/helper.ts', 'export const helper = 43;\n');
    await note('Check again');
    await canvas(tools => pressText(tools, '.memory', 'Still true'));
    await note('Counts');
    // The same note with other words, written into the file by an agent.
    await write('architecture.revim', JSON.stringify({ ...graph(), memory: [{ ...graph().memory[0], text: 'The value may change' }] }));
    await note('Not verified here');
    await canvas(tools => pressText(tools, '.memory', 'Approve'));
    await note('Counts');
    checks.push('A note about a part stops counting when its code changes, until a person says that it still holds');
    }
    async function askChecks() {
    // A newcomer has the project explained before they know which part to ask about. No AI is involved.
    await canvas(tools => pressText(tools, '.inspector', 'Explain this project'));
    await eventually(() => canvas(({ evaluate }) => evaluate(`const player = document.querySelector('.player'); return !player.hidden && /code files?/.test(player.textContent)`)), 'the project is explained');
    await canvas(({ evaluate }) => evaluate(`document.querySelector('.player [aria-label^="Close"], .player [aria-label^="Stop"], .player [aria-label^="Dismiss"]').click()`));
    checks.push('A project is explained from its map with one button');
    // A stand-in for an AI service. It answers in order and keeps what it was sent.
    const asked = [], step = (text, certainty) => ({ text, certainty, evidenceRefs: [], nodeIds: ['file:src/main.ts'], relationshipIds: [] });
    const rename = title => [{ op: 'update_node', id: 'file:src/main.ts', title }];
    const answers = [
      { title: 'A clearer name', steps: [step('This is where it starts.', 'inferred'), step('Call it Front door.', 'proposed')], edits: rename('Front door') },
      { title: 'Another idea', steps: [step('Entrance would be shorter.', 'proposed')], edits: [] },
      { title: 'Entrance', steps: [step('Here is the change.', 'proposed')], edits: rename('Entrance') }
    ];
    const server = require('node:http').createServer(async (request, response) => {
      let body = ''; for await (const chunk of request) body += chunk;
      asked.push(JSON.parse(body).messages.at(-1).content);
      response.setHeader('content-type', 'application/json').end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answers[asked.length - 1]) }, finish_reason: 'stop' }] }));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const settings = vscode.workspace.getConfiguration('revim.ai');
      for (const [name, value] of Object.entries({ provider: 'openai-compatible', model: 'stand-in', baseUrl: `http://127.0.0.1:${server.address().port}/v1` })) await settings.update(name, value, vscode.ConfigurationTarget.Global);
      const title = () => { const node = graph().nodes.find(item => item.id === 'file:src/main.ts'); return node.presentation?.title ?? node.title; };
      const original = title();
      const player = text => eventually(() => canvas(({ evaluate }) => evaluate(`const player = document.querySelector('.player'); return !player.hidden && player.textContent.includes(${JSON.stringify(text)})`)), `the answer bar shows ${text}`);
      const ask = text => canvas(async tools => { await tools.press('.composer textarea'); await tools.send('Input.insertText', { text }); await pressText(tools, '.composer', 'Ask'); });
      await canvas(async tools => { await reveal(tools); await tools.press(main); });
      // VS Code shows no dialogs in a test window, so the test answers this one. It has to be asked before anything is sent.
      const show = vscode.window.showWarningMessage, consent = [];
      vscode.window.showWarningMessage = async message => { consent.push([message, asked.length]); return 'Send Map Only'; };
      // In a narrow window the panel lies over the canvas, and the answer still has to be on top.
      await canvas(async ({ press, evaluate }) => {
        await evaluate(`window.frameElement.style.width = '600px'`); await delay(300);
        assert.equal(await evaluate(`return getComputedStyle(document.querySelector('.inspector')).position`), 'absolute', 'the narrow layout is in use');
        await press('.ask .chip'); assert.match(await evaluate(`return document.querySelector('.player p').textContent`), /Nothing on this map uses it/); assert.equal(await evaluate(`return Boolean(document.querySelector('[data-control="next"]'))`), false, 'one conclusion needs no steps'); await press('[data-control="dismiss"]');
        await evaluate(`window.frameElement.style.width = '100%'`); await delay(300);
      });
      checks.push('A question button shows its answer on top, also in a narrow window');
      await write('src/helper.ts', 'export const helper = 2;\n'); await write('src/main.ts', '// The entry.\nimport { helper } from "./helper";\nexport const main = helper;\n');
      await eventually(() => graph().relationships.some(edge => edge.source === 'file:src/main.ts' && edge.target === 'file:src/helper.ts'), 'the new import is on the map');
      const helper = '[data-node-id="file:src/helper.ts"]';
      await eventually(() => canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('${helper}'))`)), 'the canvas shows the new file');
      await canvas(async tools => { await tools.press(helper); await pressText(tools, '.ask', 'What could break if it changes?');
        assert.match(await tools.evaluate(`return document.querySelector('.player p').textContent`), /^A change to helper\.ts can break 1 file\. It uses it directly\./);
        assert.match(await tools.evaluate(`return document.querySelector('.player-work').textContent`), /main\.ts:2imports helper from "\.\/helper"/);
        await tools.press('.player-work button'); });
      await eventually(() => { const editor = vscode.window.activeTextEditor; return editor?.document.uri.path.endsWith('/src/main.ts') && editor.selection.active.line === 1; }, 'the place behind the answer opens');
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
      await canvas(async tools => { await tools.press('[data-control="dismiss"]'); await tools.press(main); });
      checks.push('An answer shows the work behind it, and each place opens in the code');
      await ask('What is a better name?');
      await player('This is where it starts.');
      const chat = () => canvas(({ evaluate }) => evaluate(`const log = document.querySelector('.work-log'), shown = item => Boolean(item?.getClientRects().length); return { request: log.querySelector('.request').textContent, steps: [...log.querySelectorAll('.steps .done')].map(item => item.textContent), text: log.textContent, working: Boolean(log.querySelector('.working')), title: shown(document.querySelector('.ask > h3')), chips: shown(document.querySelector('.ask > .chips')), box: document.querySelector('.composer textarea').value }`));
      await eventually(async () => !(await chat()).working, 'the chat shows that the answer is complete');
      const talk = await chat();
      assert.equal(talk.request, 'What is a better name?'); assert.deepEqual(talk.steps, ['Read the map']); assert.match(talk.text, /This is where it starts\./);
      assert.deepEqual([talk.title, talk.chips, talk.box], [false, false, ''], 'the conversation takes the place of the title and the question buttons');
      checks.push('A question, its steps and its answer appear as a conversation in place of "Ask Revim"');
      await canvas(async ({ press, evaluate }) => {
        assert.equal(await evaluate(`return document.querySelector('[data-control="previous"]').disabled`), true, 'there is nothing before the first step');
        await press('[data-control="next"]');
        assert.match(await evaluate(`return document.querySelector('.player p').textContent`), /Front door/);
        assert.equal(await evaluate(`return document.activeElement.dataset.control`), 'previous', 'the keyboard stays in the bar at the last step');
        await press('[data-control="previous"]');
        assert.match(await evaluate(`return document.querySelector('.player p').textContent`), /where it starts/);
      });
      vscode.window.showWarningMessage = show;
      assert.equal(consent.length, 1); assert.match(consent[0][0], /^Send this project's map to /); assert.equal(consent[0][1], 0, 'nothing was sent before permission');
      checks.push('The answer bar goes forward and back');
      assert.equal(title(), original, 'nothing changes before the reader applies it');
      await canvas(({ press }) => press('[data-control="apply"]'));
      await eventually(() => title() === 'Front door', 'the applied change reaches the document');
      await player('Applied 1 change');
      await canvas(({ press }) => press('[aria-label="Undo canvas change"]'));
      await eventually(() => title() === original, 'an applied suggestion can be undone');
      checks.push('A suggestion changes the map only after Apply, and can be undone');
      await ask('Any other idea?');
      await player('Draft map changes');
      assert.match(asked[1], /EARLIER[\s\S]*What is a better name\?[\s\S]*Front door[\s\S]*The reader applied this/);
      checks.push('The next question carries the earlier one, its suggestion and what became of it');
      await canvas(({ press }) => press('[data-control="apply"]'));
      await player('Here is the change.');
      assert.match(asked[2], /Entrance would be shorter/);
      assert.equal(title(), original, 'a draft is not applied by itself');
      await canvas(({ press }) => press('[data-control="apply"]'));
      await eventually(() => title() === 'Entrance', 'the drafted change is applied');
      checks.push('A suggestion made in words becomes a change that the reader can apply');
    } finally { server.closeAllConnections(); server.close(); }
    }
    async function workChecks() {
      // The values inside a file are compared with what Git knows.
      git('init', '-q'); git('add', 'src'); git('commit', '-qm', 'Before');
      const source = async () => String(await fs.readFile(path.join(folder.uri.fsPath, 'src/main.ts')));
      const told = async (wait, label) => { try { await wait; } catch (error) { throw new Error(`${error.message}. The panel shows: ${await canvas(({ evaluate }) => evaluate(`return document.querySelector('.inspector').innerText.slice(0, 1500)`))}`); } };
      const log = text => told(eventually(() => canvas(({ evaluate }) => evaluate(`return (document.querySelector('.work-log')?.textContent ?? '').includes(${JSON.stringify(text)})`)), `the chat shows ${text}`));
      const start = text => canvas(async tools => { await tools.press('.composer textarea'); await tools.send('Input.insertText', { text }); await pressText(tools, '.composer', 'Start'); });
      // What the Claude Code row in the side bar does: once with the panel hidden, once with the map closed.
      const ready = () => eventually(() => canvas(({ evaluate }) => evaluate(`return document.activeElement === document.querySelector('.composer textarea') && document.querySelector('.composer .picker').textContent.includes('Manual')`)), 'the chat is open and ready to type in');
      await canvas(async tools => { await tools.press('[aria-label="Visual history"]'); });
      await vscode.commands.executeCommand('revim.openChat');
      try { await ready(); } catch (error) { throw new Error(`${error.message}: ${await canvas(({ evaluate }) => evaluate(`return JSON.stringify({ active: document.activeElement?.outerHTML.slice(0, 200), focus: document.hasFocus(), mode: document.querySelector('.composer .picker')?.textContent, hidden: document.querySelector('.inspector').hidden, text: document.querySelector('.inspector').innerText.slice(0, 300) })`))}`); }
      // VS Code may take the focus away and give it back after the chat was opened. Here that order is certain.
      assert.equal(await canvas(({ evaluate }) => evaluate(`window.dispatchEvent(new MessageEvent('message', { data: { type: 'openChat' } })); const box = document.querySelector('.composer textarea'), before = document.activeElement === box; box.blur(); const lost = document.activeElement === document.body; window.dispatchEvent(new Event('focus')); return [before, lost, document.activeElement === box].join()`)), 'true,true,true', 'the cursor returns to the question box');
      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
      await vscode.commands.executeCommand('revim.openChat');
      await eventually(async () => { try { await canvas(() => true); return true; } catch { return false; } }, 'the map opens again');
      try { await ready(); } catch (error) { throw new Error(`${error.message}: ${await canvas(({ evaluate }) => evaluate(`return JSON.stringify({ active: document.activeElement?.outerHTML.slice(0, 200), focus: document.hasFocus(), mode: document.querySelector('.composer .picker')?.textContent, hidden: document.querySelector('.inspector').hidden, text: document.querySelector('.inspector').innerText.slice(0, 300) })`))}`); }
      checks.push('The side bar opens the chat, ready to type in');
      await canvas(({ send }) => send('Input.insertText', { text: 'half a sentence' }));
      await write('src/other.ts', 'export const other = 1;\n');
      await eventually(async () => String(await fs.readFile(architectureUri.fsPath)).includes('file:src/other.ts'), 'the map updates while someone types');
      await delay(300);
      await canvas(async ({ evaluate }) => { assert.equal(await evaluate(`const box = document.querySelector('.composer textarea'); const kept = document.activeElement === box && box.value; box.value = ''; return kept;`), 'half a sentence', 'the cursor stays in the question box'); });
      checks.push('A live update leaves the cursor in the question box');
      await canvas(async tools => { await reveal(tools); await tools.press(main); });
      await eventually(() => canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('.composer.connected .picker'))`)), 'Claude Code is offered');
      await canvas(async tools => { await tools.press('.composer .picker'); assert.match(await tools.evaluate(`return document.querySelector('.picker-list').textContent`), /Claude Code works here/); await tools.evaluate(`[...document.querySelectorAll('.picker-list button')].find(item => item.textContent.startsWith('Manual')).click()`); });
      await start('Make main 2');
      try { await log('Edit src/main.ts?'); } catch (error) { throw new Error(`${error.message}. The panel shows: ${await canvas(({ evaluate }) => evaluate(`return document.querySelector('.inspector').innerText.slice(0, 1500)`))}`); }
      const trace = () => canvas(({ evaluate }) => evaluate(`const log = document.querySelector('.work-log'), last = log.querySelectorAll('.thought'), thought = last[last.length - 1]; return { title: thought.querySelector('summary').textContent, thought: thought.querySelector('p').textContent, open: thought.open, steps: [...log.querySelectorAll('.steps li')].map(item => [item.className, item.textContent]), working: log.querySelector('.working')?.textContent }`));
      const waiting = await trace();
      assert.match(waiting.title, /^Thought for \d+s$/); assert.equal(waiting.thought, 'I should read the file first.'); assert.equal(waiting.open, false, 'a finished thought is folded');
      assert.deepEqual(waiting.steps, [['done', 'Read src/main.ts'], ['running', 'Edit src/main.ts']]); assert.match(waiting.working, /^Waiting for your answer\d+s$/);
      await delay(2000);
      assert.equal(await source(), 'export const main = 1;\n', 'nothing changes while the question waits');
      await canvas(async ({ evaluate }) => { assert.match(await evaluate(`return document.querySelector('.work-question pre').textContent`), /- main = 1\n\+ main = 2/); assert.equal(await evaluate(`return document.querySelector('.composer textarea').value`), ''); });
      await canvas(tools => pressText(tools, '.work-question', "Don't allow"));
      await log('I left it alone.'); await log('The code is the same as before.'); await log('Done.');
      const over = await trace();
      assert.deepEqual(over.steps[1], ['failed', 'Edit src/main.ts did not work']); assert.equal(over.working, undefined, 'nothing says that it is still working');
      checks.push('The chat shows the thinking, each step and how it ended');
      assert.equal(await source(), 'export const main = 1;\n');
      checks.push('Claude Code asks in the chat, and a no is respected');
      await start('Make main 2 now');
      await eventually(() => canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('.work-question'))`)), 'the second question');
      if (process.env.REVIM_HOST_SHOT) await canvas(async ({ send }) => { const { result } = await send('Page.captureScreenshot'); if (result?.data) await fs.writeFile(process.env.REVIM_HOST_SHOT, Buffer.from(result.data, 'base64')); });
      // A redraw must not move the conversation, not even for one frame: a click would land beside the button.
      const [place, after] = await canvas(({ evaluate }) => evaluate(`const at = () => document.querySelector('.work-log').scrollTop, before = at(); window.dispatchEvent(new MessageEvent('message', { data: { type: 'openChat' } })); return [before, at()]`));
      assert.ok(place > 0, 'the conversation is long enough to scroll'); assert.equal(after, place, 'the conversation stays where it was when the panel is drawn again');
      await canvas(tools => pressText(tools, '.work-question', 'Allow'));
      await log('I changed main to 2.');
      await eventually(async () => await source() === 'export const main = 2;\n', 'the allowed change is made');
      checks.push('An allowed change is made, with every step in the chat');
      await told(eventually(() => canvas(({ evaluate }) => evaluate(`const found = [...document.querySelectorAll('.work-log .checked')].pop(); return /src\\/main\\.ts: main: 1 . 2/.test(found?.textContent ?? '')`)), 'the code itself says what changed'));
      await canvas(async tools => { await tools.press('[aria-label="Visual history"]'); });
      await told(eventually(() => canvas(({ evaluate }) => evaluate(`const text = document.querySelector('.inspector').textContent; return text.includes('Make main 2 now') && text.includes('1,200 tokens in, 34 out') && text.includes('1 allowed, 0 refused')`)), 'the history tells how the work went'));
      checks.push('After the work Revim compares the code itself, and keeps what the agent reported');
      // Someone gives the finished work another author.
      const recordFile = path.join(folder.uri.fsPath, '.revim', 'tasks.json'), realRecords = await fs.readFile(recordFile, 'utf8');
      assert.equal(await canvas(({ evaluate }) => evaluate(`return document.querySelectorAll('.record-warning').length`)), 0, 'a real record has no warning');
      await write('.revim/tasks.json', JSON.stringify(JSON.parse(realRecords).map(task => ({ ...task, author: 'Somebody' }))));
      await told(eventually(() => canvas(({ evaluate }) => evaluate(`return [...document.querySelectorAll('.record-warning')].some(item => item.textContent.includes('changed outside Revim'))`)), 'a changed record is pointed out'));
      await write('.revim/tasks.json', realRecords);
      await told(eventually(() => canvas(({ evaluate }) => evaluate(`return document.querySelectorAll('.record-warning').length === 0`)), 'the real record has no warning again'));
      checks.push('A record of work that was changed outside Revim is pointed out');
      await canvas(async tools => { await tools.press(main); });
      await start('Please wait');
      await log('Still here.');
      await canvas(tools => pressText(tools, '.composer', 'Stop'));
      await log('Stopped.');
      checks.push('A follow-up continues the same session and can be stopped');
      assert.equal(vscode.window.terminals.length, 0, 'no terminal was opened');
      checks.push('No terminal is used');
    }
    async function projectChecks() {
    git('init', '-q'); git('add', 'src'); git('commit', '-qm', 'Before');
    await write('src/main.ts', 'export const main = 43;\n');
    const panel = text => eventually(() => canvas(({ evaluate }) => evaluate(`return document.querySelector('.inspector').textContent.includes(${JSON.stringify(text)})`)), `the panel shows ${text}`);
    await canvas(async tools => { await tools.press('[aria-label="Visual history"]'); await pressText(tools, '.inspector', 'Since the last commit'); });
    await panel('1 file changed in 1 area');
    await canvas(async tools => {
      await tools.evaluate(`document.querySelectorAll('.area').forEach(item => { item.open = true; })`);
      assert.deepEqual(await tools.evaluate(`const box = document.querySelector('.code-change.value'); return [box.querySelector('b').textContent, box.querySelector('del').textContent, box.querySelector('ins').textContent]`), ['main', '1', '43']);
      await pressText(tools, '.code-change', 'Change this with your agent');
      assert.match(await tools.evaluate(`return document.querySelector('.inspector textarea').value`), /About main \(src\/main\.ts, line 1\)\. It was: 1\. It is now: 43\./);
    });
    checks.push('A changed value shows old and new, and can be handed to the agent');
    await canvas(async tools => { await tools.press('[aria-label="Visual history"]'); await pressText(tools, '.inspector', 'Since the last commit'); });
    await panel('Changed code that no test reaches');
    checks.push('Changed code without a test is pointed out');
    await write('lcov.info', 'SF:src/main.ts\nDA:1,0\nend_of_record\n');
    execFileSync(process.execPath, [path.join(__dirname, '..', 'out', 'revim.cjs'), 'import', 'lcov.info'], { cwd: folder.uri.fsPath, stdio: 'pipe', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    await canvas(async tools => { await tools.press('[aria-label="Visual history"]'); await pressText(tools, '.inspector', 'Since the last commit'); });
    await panel('0 of 1'); await panel('Line 1 of main');
    checks.push('An imported coverage report says which changed lines did not run');
    await write('src/main.ts', 'export const main = 43;\nfunction forgotten() { return main; }\n');
    await canvas(async tools => { await tools.press('[aria-label="More actions"]'); await pressText(tools, '.menu', 'Look for unused and repeated code'); });
    await eventually(async () => { try { return JSON.parse(await fs.readFile(path.join(folder.uri.fsPath, '.revim', 'findings.json'), 'utf8')).some(run => run.findings.some(item => /forgotten/.test(item.text))); } catch { return false; } }, 'the inspection is kept');
    await canvas(async tools => { await reveal(tools); await tools.press(main); });
    await panel('Nothing in this file uses forgotten');
    checks.push('Looking for unused code shows it on the part');
    await write('src/main.ts', 'export const main = 43;\n');
    await canvas(async tools => { await tools.press('[aria-label="Visual history"]'); await pressText(tools, '.inspector', 'Since the last commit'); });
    await panel('1 file changed in 1 area');
    const banner = text => eventually(() => canvas(({ evaluate }) => evaluate(`return document.querySelector('.canvas > .banner').textContent.includes(${JSON.stringify(text)})`)), `the bar above the map says ${text}`);
    await write('src/main.ts', 'export const main = 1;\n');
    await banner('Nothing changed that Revim can see');
    await write('src/main.ts', 'export const main = 43;\n');
    await banner('1 file changed in 1 area');
    checks.push('The bar above a comparison follows the code while it changes');
    await canvas(async tools => { assert.ok(await tools.evaluate(`return Boolean(document.querySelector('.stage [data-change]'))`), 'the canvas marks the change'); await reveal(tools); await tools.press(main); await tools.press('.ask .chip');
      assert.ok(await tools.evaluate(`return !document.querySelector('.player').hidden && !document.querySelector('.in-past')`), 'a question asked while comparing is answered on the current map'); });
    checks.push('Comparing with the last commit shows what changed on the canvas and in words');
    const gate = check => `export function open(user: { isAdmin: boolean }) {\n${check}  return 'open';\n}\n`;
    await write('src/gate.ts', gate("  if (!user.isAdmin) throw new Error('no');\n")); git('add', 'src'); git('commit', '-qm', 'Gate');
    await write('src/gate.ts', gate('')); await eventually(() => graph().nodes.some(node => node.id === 'file:src/gate.ts'), 'the new file is on the map');
    await canvas(async tools => { await tools.press('[aria-label="Visual history"]'); await pressText(tools, '.inspector', 'Since the last commit'); });
    await panel('A check was taken out');
    if (process.env.REVIM_HOST_SHOT) await fs.writeFile(`${process.env.REVIM_HOST_SHOT}.review.html`, await canvas(({ evaluate }) => evaluate(`return document.querySelector('.inspector').innerHTML`)));
    assert.deepEqual(await canvas(({ evaluate }) => evaluate(`const box = document.querySelector('.finding'); return [box.getAttribute('aria-label'), box.querySelector('del').textContent.includes('isAdmin')]`)), ['Look at this first: A check was taken out', true]);
    const strict = () => { try { return [0, execFileSync(process.execPath, [path.join(__dirname, '..', 'out', 'revim.cjs'), 'review', '--strict', folder.uri.fsPath], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' })]; } catch (error) { return [error.status, String(error.stdout)]; } };
    assert.equal(strict()[0], 1, 'an open finding fails a strict review');
    const [{ id: findingId, rule }] = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, '..', 'out', 'revim.cjs'), 'review', '--json', folder.uri.fsPath], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' })).findings;
    // An agent writes into the file that the owner set it aside.
    await write('architecture.revim', JSON.stringify({ ...graph(), setAside: [{ id: findingId, rule, path: 'src/gate.ts', reason: 'The owner said yes', statedBy: 'Owner', statedAt: new Date().toISOString() }] }));
    await panel('That is not verified here');
    assert.ok(await canvas(({ evaluate }) => evaluate(`return !document.querySelector('.set-aside') && !document.querySelector('.inspector').textContent.includes('The owner said yes')`)), 'a forged decision hides nothing and its reason is not shown');
    assert.equal(strict()[0], 1, 'nor does it count on the command line');
    await canvas(async tools => { await pressText(tools, '.finding', 'Set aside'); await type(tools, '.finding textarea', 'Only staff can reach this page'); await tools.press('.finding .primary'); });
    await eventually(() => canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('.set-aside') && !document.querySelector('[data-section="change-review"] > .section-body > .finding'))`)), 'the person sets the finding aside');
    assert.deepEqual([graph().setAside.length, graph().setAside[0].reason, Boolean(graph().setAside[0].signature)], [1, 'Only staff can reach this page', true], 'the reason is saved and signed');
    const [status, output] = strict();
    assert.equal(status, 0, output); assert.match(output, /Set aside by a person:[^]*Only staff can reach this page/);
    await canvas(async tools => { await tools.evaluate(`document.querySelector('.set-aside summary').scrollIntoView({ block: 'center' })`); await tools.press('.set-aside summary'); });
    if (process.env.REVIM_HOST_SHOT) await fs.writeFile(`${process.env.REVIM_HOST_SHOT}.aside.html`, await canvas(({ evaluate }) => evaluate(`return document.querySelector('.inspector').innerHTML`)));
    await canvas(tools => pressText(tools, '.set-aside', 'Reopen'));
    await eventually(() => !graph().setAside.length && strict()[0] === 1, 'reopening brings it back');
    await eventually(() => canvas(({ evaluate }) => evaluate(`return !document.querySelector('.set-aside') && Boolean(document.querySelector('.finding'))`)), 'the panel shows it as open again');
    checks.push('A finding is set aside with a reason by a person only, counts on the command line, and can be reopened');
    await canvas(tools => pressText(tools, '.finding', 'gate.ts')); await panel('src/gate.ts');
    checks.push('A review of the change names a check that was taken out, and leads to its part');
    const fee = rate => `export const COMMISSION_RATE = ${rate};\n`;
    await write('src/fee.ts', fee('0.05')); await write('src/shop.ts', "import { COMMISSION_RATE } from './fee';\nconst total = (price: number) => price * COMMISSION_RATE;\nconst app = make();\napp.post('/checkout', (req: any, res: any) => res.json(total(req.body.price)));\n"); await write('GUIDE.md', '# Shop\n\n`COMMISSION_RATE` is 0.05.\n'); git('add', 'src', 'GUIDE.md'); git('commit', '-qm', 'Fee'); await write('src/fee.ts', fee('0.08'));
    await eventually(() => graph().nodes.some(node => node.id === 'file:src/fee.ts'), 'the fee is on the map');
    await canvas(async tools => { await tools.press('[aria-label="Visual history"]'); await pressText(tools, '.inspector', 'Since the last commit'); });
    await panel('A document was left behind'); await panel('Says 0.05 for COMMISSION_RATE. In the code it is 0.08 now');
    if (process.env.REVIM_HOST_SHOT) await fs.writeFile(`${process.env.REVIM_HOST_SHOT}.behind.html`, await canvas(({ evaluate }) => evaluate(`return document.querySelector('.inspector').innerHTML`)));
    assert.equal(await canvas(({ evaluate }) => evaluate(`return document.querySelector('.finding-says').textContent`)), '`COMMISSION_RATE` is 0.05.');
    await panel('Comes out at');
    assert.deepEqual(await canvas(({ evaluate }) => evaluate(`const row = [...document.querySelectorAll('.finding .code-users')].find(item => item.textContent.startsWith('Comes out at')), chip = row.querySelector('button'); return [chip.textContent, chip.title]`)), ['POST /checkout', 'src/shop.ts, line 4, through total']);
    checks.push('A changed figure names the address where it comes out, and the way there');
    await canvas(tools => pressText(tools, '.finding', 'Line 3'));
    await eventually(() => vscode.window.visibleTextEditors.some(editor => editor.document.uri.path.endsWith('/GUIDE.md') && editor.selection.active.line === 2), 'the document opens at the sentence');
    checks.push('A document that a change left behind is quoted and opens at its line');
    const editorAsks = (action, input) => JSON.parse(execFileSync(process.execPath, [path.join(__dirname, '..', 'out', 'revim.cjs'), 'bridge', folder.uri.fsPath, action], { input: JSON.stringify(input), env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' }));
    const work = editorAsks('work-start', { request: 'Raise it to 9%', nodeId: 'file:src/fee.ts' });
    await write('src/fee.ts', fee('0.09')); await write('src/gate.ts', gate("  if (!user.isAdmin) throw new Error('never');\n"));
    const { lines } = editorAsks('work-finish', { id: work.id, nodeId: 'file:src/fee.ts' });
    assert.ok(lines.some(line => line.startsWith('Was this asked for? src/gate.ts')), lines.join('\n'));
    await canvas(async tools => { await tools.press('[aria-label="Visual history"]'); });
    await panel('Raise it to 9%'); await canvas(tools => pressText(tools, '.timeline', 'What changed'));
    await panel('Was this asked for?'); await panel('Held against src/fee.ts, which was selected for this work');
    if (process.env.REVIM_HOST_SHOT) await fs.writeFile(`${process.env.REVIM_HOST_SHOT}.asked.html`, await canvas(({ evaluate }) => evaluate(`return document.querySelector('.inspector').innerHTML`)));
    checks.push('Work that nothing connects with the selected part is questioned in the chat and beside the canvas');
    await canvas(async tools => { await tools.press('[aria-label="More actions"]'); await pressText(tools, '.menu', 'Parts library (L)'); });
    await panel('tools described');
    await canvas(tools => pressText(tools, '.inspector', 'Open the Engineering Map'));
    await eventually(() => vscode.window.tabGroups.all.some(group => group.tabs.some(tab => tab.input?.uri?.path.endsWith('/engineering.revim'))), 'the Engineering Map opens');
    checks.push('The parts library lists tools and opens the Engineering Map');
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    await write('package.json', JSON.stringify({ name: 'fixture', scripts: { test: 'node --version' } }));
    execFileSync(process.execPath, [path.join(__dirname, '..', 'out', 'revim.cjs'), 'harness', 'add', 'checks-only'], { cwd: folder.uri.fsPath, stdio: 'pipe', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    await vscode.commands.executeCommand('vscode.openWith', vscode.Uri.joinPath(folder.uri, 'engineering.revim'), 'revim.visualDocument');
    const flow = '[data-node-id="flow:checks-only"]';
    await eventually(async () => { try { return await canvas(({ evaluate }) => evaluate(`return Boolean(document.querySelector('${flow}'))`)); } catch { return false; } }, 'the harness is on the map');
    await canvas(async tools => { await tools.press(flow); await pressText(tools, '.inspector', 'Prepare in the sandbox'); if (process.env.REVIM_HOST_SHOT) await fs.writeFile(process.env.REVIM_HOST_SHOT, await tools.evaluate(`return document.querySelector('.inspector').innerText`)); });
    await eventually(() => vscode.window.terminals.some(terminal => terminal.name === 'Revim sandbox'), 'the sandbox command is prepared');
    checks.push('The sandbox button prepares a run in a terminal');
    }
  } catch (error) {
    await fs.writeFile(resultPath, JSON.stringify({ passed: false, version: vscode.version, checks: checks.list, error: error.stack }, null, 2));
    throw error;
  }
};
