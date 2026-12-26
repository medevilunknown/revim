// Runs the AI module against local servers that speak each provider's protocol. No real service is contacted.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { build } = require("esbuild");

let ai, agent, voice, claude, vscode, folder;
test.before(async () => {
  // A Claude Code that is really installed here must never be started by a test.
  process.env.PATH = (process.env.PATH ?? "").split(path.delimiter).filter(place => !["claude", "claude.exe", "claude.cmd"].some(name => fs.existsSync(path.join(place, name)))).join(path.delimiter);
  folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-ai-")));
  fs.mkdirSync(path.join(folder, "src"));
  fs.writeFileSync(path.join(folder, "src", "pay.ts"), 'const apiKey = "sk-live-abcdefghijklmnopqrstuvwxyz123456";\nexport const pay = 1;\n');
  fs.writeFileSync(path.join(folder, ".env"), "TOKEN=hidden-value\n");
  await build({ absWorkingDir: path.join(__dirname, ".."), stdin: { contents: 'export * as ai from "./src/ai"; export * as agent from "./src/agent"; export * as voice from "./src/voice"; export * as claude from "./src/claude"; export * as vscode from "vscode";', resolveDir: path.join(__dirname, ".."), loader: "ts" }, alias: { vscode: path.join(__dirname, "support", "vscode.js") }, bundle: true, platform: "node", format: "cjs", outfile: path.join(folder, "bundle.cjs"), logLevel: "error" });
  ({ ai, agent, voice, claude, vscode } = require(path.join(folder, "bundle.cjs")));
  vscode = vscode.default ?? vscode;
});
test.after(() => fs.rmSync(folder, { recursive: true, force: true }));
test.beforeEach(() => { for (const key of Object.keys(vscode.settings)) delete vscode.settings[key]; vscode.secrets.clear(); vscode.state.clear(); vscode.answers.length = 0; vscode.asked.length = 0; vscode.workspace.isTrusted = true; });

const document = () => ({
  schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0", project: { name: "Shop" }, relationships: [], evidence: [], views: [], annotations: [],
  nodes: [{ id: "pay", kind: "feature", title: "Pay", position: { x: 0, y: 0 }, sources: [{ path: "src/pay.ts" }, { path: ".env" }, { path: "../outside.ts" }] }]
});
const good = JSON.stringify({ title: "Paying", steps: [{ text: "Pay charges once.", certainty: "inferred", nodeIds: ["pay"] }], edits: [{ op: "update_node", id: "pay", title: "Payments" }] });
async function serve(t, handler) {
  const requests = [];
  const server = http.createServer(async (request, response) => {
    let body = ""; for await (const chunk of request) body += chunk;
    const entry = { url: request.url, headers: request.headers, body: body ? JSON.parse(body) : undefined };
    requests.push(entry); handler(entry, response, requests.length);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { requests, url: `http://127.0.0.1:${server.address().port}` };
}
const chat = (response, content, extra = {}) => response.setHeader("content-type", "application/json").end(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop", ...extra }] }));
const ask = (signal = new AbortController().signal) => new ai.Assistant(vscode.context).ask(document(), vscode.Uri.file(folder), "What does pay do?", "pay", signal);
const local = url => Object.assign(vscode.settings, { provider: "openai-compatible", model: "local-model", baseUrl: `${url}/v1` });

test("an OpenAI-compatible service answers with an explanation and a previewed edit", async t => {
  const { requests, url } = await serve(t, (_request, response) => chat(response, `Here you go:\n\`\`\`json\n${good}\n\`\`\``));
  local(url); vscode.answers.push("Send Map and Source");
  const reply = await ask();
  assert.equal(reply.explanation.title, "Paying");
  assert.equal(reply.preview.document.nodes[0].title ?? "", "Payments");
  assert.equal(reply.author, "local-model");
  assert.equal(requests[0].url, "/v1/chat/completions");
  const sent = JSON.stringify(requests[0].body);
  assert.match(sent, /export const pay/);
  assert.doesNotMatch(sent, /sk-live-|hidden-value/, "keys and environment files are not sent");
  await ask().catch(() => undefined);
  assert.equal(vscode.asked.filter(item => item.kind === "consent").length, 1, "permission is asked once");
});

test("nothing is sent without permission, in an untrusted workspace, or to a place the project chose", async t => {
  const { requests, url } = await serve(t, (_request, response) => chat(response, good));
  local(url);
  vscode.answers.push(undefined);
  assert.equal(await ask(), undefined);
  vscode.answers.push("See What Is Sent");
  assert.equal(await ask(), undefined);
  assert.match(vscode.asked.at(-1).detail, /What does pay do/);
  vscode.workspace.isTrusted = false;
  await assert.rejects(ask(), /Trust this workspace/);
  vscode.workspace.isTrusted = true;
  delete vscode.settings.provider; vscode.settings["workspace.provider"] = "openai-compatible"; vscode.settings["workspace.baseUrl"] = url;
  assert.equal(ai.settings(), undefined);
  assert.equal(requests.length, 0);
});

test("map-only permission leaves source out, and a new destination asks again", async t => {
  const { requests, url } = await serve(t, (_request, response) => chat(response, good));
  const other = await serve(t, (_request, response) => chat(response, good));
  local(url); vscode.answers.push("Send Map Only");
  await ask();
  assert.doesNotMatch(JSON.stringify(requests[0].body), /export const pay/);
  local(other.url); vscode.answers.push(undefined);
  assert.equal(await ask(), undefined);
  assert.equal(other.requests.length, 0);
});

test("one unusable reply is corrected, a second is reported", async t => {
  const { requests, url } = await serve(t, (_request, response, count) => chat(response, count === 2 ? good : "Sure! It pays."));
  local(url); vscode.answers.push("Send Map Only");
  assert.ok((await ask()).explanation);
  assert.match(JSON.stringify(requests[1].body.messages.at(-1)), /not a JSON object/);
  await assert.rejects(ask(), /could not be used/);
  assert.equal(requests.length, 4);
});

test("failures are explained, redirects are refused and stopping stops", async t => {
  const target = await serve(t, (_request, response) => chat(response, good));
  let mode = "401";
  const { url } = await serve(t, (_request, response) => {
    if (mode === "401") { response.statusCode = 401; response.end(JSON.stringify({ error: { message: "bad key" } })); }
    if (mode === "redirect") { response.statusCode = 307; response.setHeader("location", `${target.url}/v1/chat/completions`); response.end(); }
    if (mode === "cut") chat(response, "{", { finish_reason: "length" });
  });
  local(url); vscode.answers.push("Send Map Only");
  await assert.rejects(ask(), /401: bad key/);
  mode = "redirect"; await assert.rejects(ask());
  assert.equal(target.requests.length, 0);
  mode = "cut"; await assert.rejects(ask(), /cut off/);
  mode = "hang";
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 100);
  assert.equal(await ask(controller.signal), undefined);
});

test("Claude is called through the official SDK with streaming and the refusal fallback", async t => {
  let stop = "end_turn";
  const { requests, url } = await serve(t, (request, response) => {
    if (request.url.startsWith("/v1/models")) { response.setHeader("content-type", "application/json").end(JSON.stringify({ data: [{ id: "claude-haiku-5-5", type: "model" }, { id: "claude-opus-5-6", type: "model" }], has_more: false, first_id: "a", last_id: "b" })); return; }
    response.setHeader("content-type", "text/event-stream");
    const events = [{ type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: good } }, { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 9 } }, { type: "message_stop" }];
    response.end(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(""));
  });
  const saved = process.env.ANTHROPIC_BASE_URL;
  process.env.ANTHROPIC_BASE_URL = url;
  t.after(() => { if (saved === undefined) delete process.env.ANTHROPIC_BASE_URL; else process.env.ANTHROPIC_BASE_URL = saved; });
  vscode.answers.push(detail => detail.items.find(item => item.provider === "anthropic"), "test-key", detail => detail.items[0]);
  assert.equal(await new ai.Assistant(vscode.context).choose(), true, JSON.stringify(vscode.asked));
  assert.equal(vscode.settings.model, "claude-opus-5-6");
  assert.ok(!JSON.stringify(vscode.settings).includes("test-key"), "the key is kept out of settings");
  vscode.answers.push("Send Map Only");
  assert.ok((await ask()).explanation);
  const { body, headers } = requests.at(-1);
  assert.equal(headers.authorization, "Bearer test-key");
  assert.equal(body.stream, true);
  assert.equal(body.fallbacks, "default");
  assert.match(headers["anthropic-beta"], /server-side-fallback/);
  stop = "refusal"; await assert.rejects(ask(), /declined/);
  await new ai.Assistant(vscode.context).forget();
  assert.equal(vscode.secrets.size, 0);
  assert.equal(ai.settings(), undefined);
});

test("addresses must be encrypted unless they are on this computer", () => {
  for (const url of ["https://api.example.com/v1", "http://localhost:11434/v1", "http://127.0.0.1:1/v1", "http://[::1]:1/v1"]) assert.ok(ai.checkedUrl(url));
  for (const url of ["http://api.example.com/v1", "http://localhost.evil.com/v1", "file:///etc/passwd", "https://user:pass@x.com", "nonsense"]) assert.throws(() => ai.checkedUrl(url), undefined, url);
});

test("setup commands quote paths and match each agent's syntax", { skip: process.platform === "win32" }, () => {
  const server = "/Users/a b/it's/revim.cjs", quoted = `'/Users/a b/it'\\''s/revim.cjs'`;
  const node = { command: "node", env: {} };
  assert.equal(agent.setupFor("claude", server, node).terminal, `claude mcp add revim -- node ${quoted} mcp`);
  assert.equal(agent.setupFor("codex", server, node).terminal, `codex mcp add revim -- node ${quoted} mcp`);
  assert.equal(agent.setupFor("gemini", server, node).terminal, `gemini mcp add --scope project revim node ${quoted} mcp`);
  assert.deepEqual(JSON.parse(agent.setupFor("cursor", server, node).config), { mcpServers: { revim: { command: "node", args: [server, "mcp"] } } });
});

test("Claude Code answers with its own sign-in, without tools, project folder or project extensions", { skip: process.platform === "win32" && "the stand-in is a script" }, async t => {
  const bin = path.join(folder, "bin"), log = path.join(folder, "claude-call.json");
  fs.mkdirSync(bin, { recursive: true });
  let answer = { result: good, is_error: false };
  const offered = [{ value: "default", displayName: "Default (recommended)", description: "Opus 9 for everyday work", supportedEffortLevels: ["low", "high"], supportsAutoMode: true }, { value: "sonnet", displayName: "Sonnet 9", description: "Efficient", supportedEffortLevels: ["low", "high"], supportsAutoMode: true }, { value: "opus", displayName: "Opus 9", supportedEffortLevels: ["high"], overflow: true }, { value: "x; rm", displayName: "Bad" }];
  const listing = JSON.stringify({ type: "control_response", response: { subtype: "success", response: { models: offered, account: { email: "person@example.com" } } } });
  const install = () => fs.writeFileSync(path.join(bin, "claude"), `#!${process.execPath}\nlet text = ""; process.stdin.on("data", part => { text += part; if (text.includes("control_request")) { console.log(${JSON.stringify(listing)}); } }).on("end", () => { require("fs").writeFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), text, cwd: process.cwd() })); console.log(${JSON.stringify(JSON.stringify(answer))}); });\n`, { mode: 0o755 });
  install();
  const saved = process.env.PATH; process.env.PATH = `${bin}${path.delimiter}${saved}`; t.after(() => { process.env.PATH = saved; });
  vscode.answers.push(detail => detail.items.find(item => item.provider === "claude-code"), detail => detail.items.find(item => item.label === "Sonnet 9"));
  const first = new ai.Assistant(vscode.context);
  assert.equal(first.choice().name, "Default, through Claude Code", "an installed Claude Code is offered before anything is chosen");
  assert.equal(await first.choose(), true);
  assert.equal(first.choice().name, "Sonnet 9, through Claude Code");
  assert.deepEqual(first.choice().models, [{ id: "", label: "Default (recommended)", detail: "Opus 9 for everyday work", auto: true }, { id: "sonnet", label: "Sonnet 9", detail: "Efficient", auto: true }, { id: "opus", label: "Opus 9", more: true, auto: false }]);
  assert.doesNotMatch(JSON.stringify([...vscode.state]), /person@example/, "account details are not kept");
  vscode.answers.push("Send Map Only");
  assert.equal((await ask()).explanation.title, "Paying");
  const { args, text, cwd } = JSON.parse(fs.readFileSync(log, "utf8"));
  assert.equal(args[args.indexOf("--tools") + 1], "");
  assert.equal(args[args.indexOf("--model") + 1], "sonnet");
  for (const flag of ["-p", "--safe-mode", "--strict-mcp-config", "--no-session-persistence"]) assert.ok(args.includes(flag), flag);
  assert.match(text, /What does pay do/);
  assert.ok(!args.join(" ").includes("What does pay do"), "the question is not visible in the process list");
  assert.notEqual(cwd, folder);
  assert.ok(!args.includes("--effort"), "effort is left to the model until someone chooses");
  const assistant = new ai.Assistant(vscode.context);
  await assistant.set("effort", "high"); await assistant.set("model", "opus"); await assistant.set("model", "not-offered"); await assistant.set("effort", "extreme");
  assert.deepEqual([assistant.choice().model, assistant.choice().effort], ["opus", "high"]);
  await ask();
  const later = JSON.parse(fs.readFileSync(log, "utf8")).args;
  assert.deepEqual([later[later.indexOf("--model") + 1], later[later.indexOf("--effort") + 1]], ["opus", "high"]);
  answer = { result: "Please run /login", is_error: true }; install();
  await assert.rejects(ask(), /Claude Code said: Please run \/login/);
});
test("without a list from Claude Code its usual names are offered", { skip: process.platform === "win32" && "the stand-in is a script" }, async t => {
  const bin = path.join(folder, "old-bin"); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "claude"), `#!${process.execPath}\nconsole.log("not JSON"); process.exit(1);\n`, { mode: 0o755 });
  const saved = process.env.PATH; process.env.PATH = `${bin}${path.delimiter}${saved}`; t.after(() => { process.env.PATH = saved; });
  const assistant = new ai.Assistant(vscode.context);
  assert.deepEqual((await assistant.claudeModels()).map(item => item.id), ["", "opus", "sonnet", "haiku", "fable"]);
  await assistant.set("model", "opus");
  assert.equal(ai.settings().provider, "claude-code", "picking one of its models chooses Claude Code");
  for (const value of [undefined, {}, [null], [{ value: "a b", displayName: "x" }], [{ value: "opus" }]]) assert.deepEqual(claude.readModels(value), []);
});
test("only plain model names reach a terminal", () => {
  for (const name of ["opus", "claude-opus-5-6", "opus[1m]", "openai/gpt-5", "qwen3:8b"]) assert.ok(agent.isModelName(name), name);
  for (const name of ["", "-x", "a b", "a;b", "$(x)", "a`b", "a'b", "a\nb"]) assert.equal(agent.isModelName(name), false, name);
  assert.equal(agent.agentName("claude-code"), "Claude Code");
});

test("an answer-only question changes nothing, and picked files go along even when only the map is shared", async t => {
  const { requests, url } = await serve(t, (_request, response) => chat(response, good));
  local(url); vscode.answers.push("Send Map Only");
  const reply = await new ai.Assistant(vscode.context).ask(document(), vscode.Uri.file(folder), "What is this?", "pay", new AbortController().signal, { answerOnly: true, files: ["src/pay.ts", ".env"], notes: ["One file changed"] });
  assert.equal(reply.preview, undefined); assert.deepEqual(reply.edits, []);
  const sent = JSON.stringify(requests[0].body);
  assert.match(sent, /export const pay/); assert.match(sent, /One file changed/); assert.match(sent, /Answer only/);
  assert.doesNotMatch(sent, /hidden-value|sk-live-/);
  assert.deepEqual(new ai.Assistant(vscode.context).choice().efforts, [], "effort is not offered where it is not known to work");
});
test("speech becomes text on this computer and the sound is deleted", { skip: !["darwin", "linux"].includes(process.platform) && "recording is offered on macOS and Linux" }, async t => {
  assert.equal(voice.pausedAfterSpeech("silence_start: 0"), false);
  assert.equal(voice.pausedAfterSpeech("silence_start: 0\nsilence_end: 1.2\nsilence_start: 3.4"), true);
  const bin = path.join(folder, "voice-bin"), log = path.join(folder, "sound-path"), model = path.join(folder, "model.bin");
  fs.mkdirSync(bin); fs.writeFileSync(model, "x");
  const script = (name, body) => fs.writeFileSync(path.join(bin, name), `#!${process.execPath}\nconst fs = require("fs");\n${body}\n`, { mode: 0o755 });
  script("ffmpeg", `const out = process.argv.at(-1); fs.writeFileSync(${JSON.stringify(log)}, out); process.stdin.on("data", () => { fs.writeFileSync(out, "sound"); process.exit(0); });`);
  script("whisper-cli", 'console.log(" [BLANK_AUDIO] What does pay do?\\n");');
  const saved = process.env.PATH; process.env.PATH = `${bin}${path.delimiter}${saved}`; t.after(() => { process.env.PATH = saved; });
  assert.equal(voice.voiceReady(), false);
  vscode.settings.whisperModel = model;
  assert.equal(voice.voiceReady(), true);
  const messages = [], recorder = new voice.Voice(message => messages.push(message)), done = recorder.start(false);
  for (let tries = 0; !fs.existsSync(log) && tries < 100; tries += 1) await new Promise(resolve => setTimeout(resolve, 50));
  await new Promise(resolve => setTimeout(resolve, 100));
  recorder.stop(); await done;
  assert.deepEqual(messages.map(item => item.state), ["recording", "writing", "idle"]);
  assert.equal(messages.at(-1).text, "What does pay do?");
  assert.equal(fs.existsSync(path.dirname(fs.readFileSync(log, "utf8"))), false);
});
test("handing work to the agent types a fixed request, never the person's words", async () => {
  const context = { ...vscode.context, extensionUri: vscode.Uri.file(path.join(__dirname, "..")) };
  await agent.startWork(context, vscode.Uri.file(folder), "opus", "high", "auto");
  const { text } = vscode.asked.at(-1).detail;
  assert.match(text, /^claude ["']Call the Revim tool revim_selection and do what the person asks there\.["'] --mcp-config .+claude-mcp\.json["']? --permission-mode auto --model opus --effort high$/);
  await agent.startWork(context, vscode.Uri.file(folder), "$(touch x)", "high; x", "bypassPermissions");
  assert.doesNotMatch(vscode.asked.at(-1).detail.text, /touch|; x|--model|--effort|bypass/);
  assert.match(vscode.asked.at(-1).detail.text, /--permission-mode manual$/, "anything unknown falls back to asking");
});
