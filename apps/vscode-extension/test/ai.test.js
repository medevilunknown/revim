// Runs the AI module against local servers that speak each provider's protocol. No real service is contacted.
require("./support/home.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { build } = require("esbuild");

let ai, agent, work, connections, voice, claude, conversation, update, project, vscode, folder;
test.before(async () => {
  // A Claude Code that is really installed here must never be started by a test.
  process.env.PATH = (process.env.PATH ?? "").split(path.delimiter).filter(place => !["claude", "claude.exe", "claude.cmd"].some(name => fs.existsSync(path.join(place, name)))).join(path.delimiter);
  folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-ai-")));
  fs.mkdirSync(path.join(folder, "src"));
  fs.writeFileSync(path.join(folder, "src", "pay.ts"), 'const apiKey = "sk-live-abcdefghijklmnopqrstuvwxyz123456";\nexport const pay = 1;\n');
  fs.writeFileSync(path.join(folder, ".env"), "TOKEN=hidden-value\n");
  await build({ absWorkingDir: path.join(__dirname, ".."), stdin: { contents: 'export * as ai from "./src/ai"; export * as agent from "./src/agent"; export * as work from "./src/work"; export * as connections from "./src/connections"; export * as voice from "./src/voice"; export * as claude from "./src/claude"; export * as conversation from "./src/conversation"; export * as update from "./src/update"; export * as project from "./src/project"; export * as vscode from "vscode";', resolveDir: path.join(__dirname, ".."), loader: "ts" }, alias: { vscode: path.join(__dirname, "support", "vscode.js") }, bundle: true, platform: "node", format: "cjs", outfile: path.join(folder, "bundle.cjs"), logLevel: "error" });
  ({ ai, agent, work, connections, voice, claude, conversation, update, project, vscode } = require(path.join(folder, "bundle.cjs")));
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
const ask = (signal = new AbortController().signal, extras = {}) => new ai.Assistant(vscode.context).ask(document(), vscode.Uri.file(folder), "What does pay do?", "pay", signal, extras);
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
  const piece = delta => ({ type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_delta", delta } });
  const install = () => fs.writeFileSync(path.join(bin, "claude"), `#!${process.execPath}\nlet text = ""; process.stdin.on("data", part => { text += part; if (text.includes("control_request")) { console.log(${JSON.stringify(listing)}); } }).on("end", () => { require("fs").writeFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), text, cwd: process.cwd() })); console.log(${JSON.stringify([piece({ type: "thinking_delta", thinking: "Pay moves money." }), piece({ type: "text_delta", text: "{" }), piece({ type: "text_delta", text: "}" }), { type: "result", ...answer }].map(item => JSON.stringify(item)).join("\n"))}); });\n`, { mode: 0o755 });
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
  const seen = [];
  assert.equal((await ask(undefined, { progress: { step: (...step) => seen.push(step), thinking: text => seen.push(text) } })).explanation.title, "Paying");
  assert.deepEqual(seen, [["Read the map"], "Pay moves money.", ["Write the answer", "answer"]], "what is happening is told while the answer is on its way");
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
test("only plain model names are passed on", () => {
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
/** A stand-in that speaks the messages Claude Code 2.1 sent when this was written, and notes what it receives. */
function standIn(t, name, body) {
  const bin = path.join(folder, name), log = path.join(bin, "log.json"); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "claude"), `#!${process.execPath}
const fs = require("fs"), got = [], note = () => fs.writeFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), got }));
const send = value => process.stdout.write(JSON.stringify(value) + "\\n"), say = text => send({ type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "text", text }] } });
const use = (name, input) => send({ type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "tool_use", name, input }] } });
const may = (id, tool_name, input, more = {}) => send({ type: "control_request", request_id: id, request: { subtype: "can_use_tool", tool_name, input, ...more } });
const finish = (result, more = {}) => send({ type: "result", subtype: "success", is_error: false, result, ...more });
let rest = ""; process.stdin.on("data", part => { rest += part; const lines = rest.split("\\n"); rest = lines.pop(); for (const line of lines) { const message = JSON.parse(line); got.push(message); note(); on(message, got.length); } }); process.stdin.on("end", () => process.exit(0));
send({ type: "system", subtype: "init", session_id: "session-1" });
function on(message, count) { ${body} }
`, { mode: 0o755 });
  const saved = process.env.PATH; process.env.PATH = `${bin}${path.delimiter}${saved}`; t.after(() => { process.env.PATH = saved; });
  return () => JSON.parse(fs.readFileSync(log, "utf8"));
}
/** Runs one request. `answers` holds what the person says to each question. */
async function handOver(request, options, answers = {}) {
  const seen = [], context = { ...vscode.context, extensionUri: vscode.Uri.file(path.join(__dirname, "..")) };
  let running;
  const events = { started: id => seen.push(["started", id]), piece: (kind, text) => seen.push([kind, text]), step: (text, id) => seen.push(id ? ["step", text, id] : ["step", text]), stepDone: (id, failed) => seen.push(["stepDone", id, failed]), said: text => seen.push(["said", text]), withdrawn: id => seen.push(["withdrawn", id]),
    ask: question => { seen.push(["ask", question]); if (answers[question.id]) setImmediate(() => running.answer(question.id, answers[question.id])); } };
  running = await work.startWork(context, vscode.Uri.file(folder), request, { model: "", effort: "", mode: "manual", ...options }, events);
  return { seen, running, questions: () => seen.filter(([kind]) => kind === "ask").map(([, question]) => question) };
}
const unix = { skip: process.platform === "win32" && "the stand-in program needs a Unix shell" };

test("work happens in the chat: steps, permission and the answer, without a terminal", unix, async t => {
  const suggestion = [{ type: "addRules", behavior: "allow", destination: "localSettings", rules: [{ toolName: "Bash", ruleContent: "npm test:*" }] }];
  const log = standIn(t, "chat-bin", `
    if (count === 1) { use("Read", { file_path: process.cwd() + "/src/pay.ts" }); use("ToolSearch", { query: "x" }); say("I will change it."); may("a", "Edit", { file_path: process.cwd() + "/src/pay.ts", old_string: "pay = 1", new_string: "pay = 2" }); }
    if (count === 2) may("b", "Bash", { command: "npm test", description: "Run the tests" }, { permission_suggestions: ${JSON.stringify(suggestion)} });
    if (count === 3) may("c", "Bash", { command: "rm -rf /" }, { permission_suggestions: [{ type: "addDirectories", directories: ["/"] }] });
    if (count === 4) { send({ type: "control_request", request_id: "d", request: { subtype: "hook_callback" } }); }
    if (count === 5) finish("All done.");`);
  const words = 'Rename "pay"; $(touch x) `y`\nand test it';
  const { seen, running, questions } = await handOver(words, { model: "opus", effort: "high", mode: "auto" }, { a: { allow: true }, b: { allow: true, always: true }, c: { allow: false } });
  assert.deepEqual(await running.done, { text: "All done." });
  assert.deepEqual(seen.filter(([kind]) => kind !== "ask"), [["started", "session-1"], ["step", "Read src/pay.ts"], ["said", "I will change it."]]);
  const [edit, run, danger] = questions();
  assert.equal(edit.title, "Edit src/pay.ts?"); assert.equal(edit.detail, "- pay = 1\n+ pay = 2"); assert.equal(edit.always, undefined);
  assert.equal(run.title, "Run npm test?"); assert.equal(run.note, "Run the tests"); assert.equal(run.always, "Allow Bash(npm test:*) for this task");
  assert.equal(danger.always, undefined, "a rule Revim does not understand is not offered");
  const { args, got, cwd } = log();
  assert.equal(cwd, folder); assert.equal(got[0].message.content, words, "the words arrive unchanged");
  assert.ok(!args.some(arg => /touch|Rename/.test(arg)), "and are not on the command line");
  const after = name => args[args.indexOf(name) + 1];
  assert.equal(after("--permission-mode"), "auto"); assert.equal(after("--model"), "opus"); assert.equal(after("--effort"), "high"); assert.equal(after("--permission-prompt-tool"), "stdio");
  assert.match(after("--mcp-config"), /claude-mcp\.json$/); assert.doesNotMatch(after("--allowedTools"), /edit|undo|refresh|Bash|Write/i, "only reading the map is allowed beforehand");
  assert.deepEqual(got[1].response.response, { behavior: "allow", updatedInput: { file_path: `${folder}/src/pay.ts`, old_string: "pay = 1", new_string: "pay = 2" } });
  assert.deepEqual(got[2].response.response.updatedPermissions, [{ ...suggestion[0], destination: "session" }], "nothing is written to the project's settings");
  assert.equal(got[3].response.response.behavior, "deny"); assert.equal(got[4].response.subtype, "error");
  assert.equal(vscode.asked.some(item => item.kind === "terminal"), false);
});
test("thinking, steps and their results are shown while they happen", unix, async t => {
  const log = standIn(t, "live-bin", `
    const live = (event, parent = null) => send({ type: "stream_event", parent_tool_use_id: parent, event }), delta = (value, parent) => live({ type: "content_block_delta", delta: value }, parent);
    const tool = (id, name, input) => send({ type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "tool_use", id, name, input }] } }), result = (id, is_error) => send({ type: "user", parent_tool_use_id: null, message: { content: [{ type: "tool_result", tool_use_id: id, content: "secret output", is_error }] } });
    live({ type: "content_block_start", content_block: { type: "thinking", thinking: "" } }); delta({ type: "thinking_delta", thinking: "Look first." }); delta({ type: "signature_delta", signature: "x" }); delta({ type: "thinking_delta", thinking: "A helper thinks." }, "t9");
    tool("t1", "Read", { file_path: "/a.ts" }); result("t1"); tool("t2", "Bash", { command: "npm test" }); result("t2", true);
    delta({ type: "text_delta", text: "All " }); delta({ type: "text_delta", text: "done." }); say("All done."); finish("All done.");`);
  const { seen, running } = await handOver("Go", {});
  await running.done;
  assert.deepEqual(seen.slice(1), [["thinking", ""], ["thinking", "Look first."], ["step", "Read /a.ts", "t1"], ["stepDone", "t1", false], ["step", "Run npm test", "t2"], ["stepDone", "t2", true], ["writing", "All "], ["writing", "done."], ["said", "All done."]]);
  const { args } = log();
  assert.ok(args.includes("--include-partial-messages")); assert.deepEqual(JSON.parse(args[args.indexOf("--settings") + 1]), { showThinkingSummaries: true });
});
test("what the agent reports about its work is kept, and nothing is made up", unix, async t => {
  standIn(t, "trace-bin", `
    if (count === 1) {
      send({ type: "system", subtype: "init", session_id: "s", model: "claude-sonnet", claude_code_version: "2.1.358", permissionMode: "default" });
      const tool = (id, name, input, parent = null) => send({ type: "assistant", parent_tool_use_id: parent, message: { content: [{ type: "tool_use", id, name, input }] } });
      tool("1", "Read", { file_path: process.cwd() + "/src/pay.ts" }); tool("2", "Bash", { command: "curl -H token=abcdefghijk x" }); send({ type: "user", parent_tool_use_id: null, message: { content: [{ type: "tool_result", tool_use_id: "2", is_error: true }] } });
      tool("3", "Read", { file_path: "/x" }, "1"); tool("4", "Edit", { file_path: process.cwd() + "/src/pay.ts" });
      may("a", "Edit", { file_path: process.cwd() + "/src/pay.ts", old_string: "1", new_string: "2" });
    }
    if (count === 2) may("b", "Bash", { command: "rm x" });
    if (count === 3) finish("Done.", { num_turns: 4, total_cost_usd: 0.0123, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: { "claude-sonnet": { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 30, cacheCreationInputTokens: 5 }, "claude-haiku": { inputTokens: 1, outputTokens: 2, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 } } });`);
  const { running } = await handOver("Go", {}, { a: { allow: true }, b: { allow: false } });
  await running.done;
  const { startedAt, seconds, ...rest } = running.report();
  assert.ok(Date.parse(startedAt) && seconds >= 0);
  assert.deepEqual(rest, { agent: "Claude Code", version: "2.1.358", models: ["claude-sonnet", "claude-haiku"], mode: "manual", state: "finished", tools: { Read: 1, Bash: 1, Edit: 1 }, read: ["src/pay.ts"], edited: ["src/pay.ts"], commands: ["curl -H token=[removed] x"], failed: 1, helperSteps: 1, permissions: { asked: 2, allowed: 1, refused: 1 }, turns: 4, tokens: { input: 11, output: 22, cacheRead: 30, cacheWritten: 5 }, cost: { usd: 0.0123 } });
});
test("a report without numbers has none", unix, async t => {
  standIn(t, "silent-bin", 'finish("Hello.");');
  const { running } = await handOver("Go", {});
  await running.done;
  const report = running.report();
  assert.equal(report.tokens, undefined); assert.equal(report.cost, undefined); assert.deepEqual(report.models, []);
  standIn(t, "broken-bin", 'send({ type: "result", subtype: "error", is_error: true, result: "No credit", total_cost_usd: -1, usage: { input_tokens: "many" } });');
  const broken = await handOver("Go", {});
  await assert.rejects(broken.running.done, /No credit/);
  const { state, error, cost, tokens } = broken.running.report();
  assert.deepEqual([state, error, cost, tokens], ["failed", "No credit", undefined, undefined]);
});
test("a contradictory answer goes back once, and what stays contradictory is reported", async t => {
  const says = text => JSON.stringify({ title: "Pay", steps: [{ text, certainty: "inferred", evidenceRefs: [], nodeIds: ["pay"], relationshipIds: [] }], edits: [] });
  const run = async (...replies) => {
    let at = 0; const { requests, url } = await serve(t, (_request, response) => chat(response, replies[Math.min(at++, replies.length - 1)])); local(url);
    vscode.answers.push("Send Map Only");
    const shop = { ...document(), nodes: [...document().nodes, { id: "bank", kind: "feature", title: "Bank" }] };
    return { reply: await new ai.Assistant(vscode.context).ask(shop, vscode.Uri.file(folder), "What does pay do?", "pay", new AbortController().signal, { answers: () => ["Pay uses Bank."] }), requests };
  };
  const yes = "Pay uses Bank.", no = "Pay does not use Bank.";
  const both = JSON.stringify({ title: "Pay", steps: [yes, no].map(text => ({ text, certainty: "inferred", evidenceRefs: [], nodeIds: [], relationshipIds: [] })), edits: [] });
  const fixed = await run(both, says("It is fine."));
  assert.equal(fixed.requests.length, 2); assert.match(JSON.stringify(fixed.requests[1].body), /Contradiction: /); assert.deepEqual(fixed.reply.contradictions, []);
  const kept = await run(both, "not json");
  const old = await run(says(no));
  assert.match(old.reply.contradictions[0], /an earlier answer said “Pay uses Bank\.”/);
  assert.match(kept.reply.contradictions[0], /cannot both be true/, "a usable first answer is kept, with its contradiction");
});
test("plans and questions of the agent are answered in the chat", unix, async t => {
  const log = standIn(t, "plan-bin", `
    if (count === 1) may("q", "AskUserQuestion", { questions: [{ question: "Which one?", header: "Pick", multiSelect: false, options: [{ label: "A", description: "First" }, { label: "B" }] }] });
    if (count === 2) may("p", "ExitPlanMode", { plan: "1. Do it" });
    if (count === 3) finish("Planned.");`);
  const { running, questions } = await handOver("Plan it", { mode: "plan", resume: "session-0" }, { q: { allow: true, answers: ["B"] }, p: { allow: true } });
  await running.done;
  const [choice, plan] = questions(), { got, args } = log();
  assert.deepEqual(choice.choices, [{ question: "Which one?", many: false, options: [{ label: "A", detail: "First" }, { label: "B" }] }]);
  assert.deepEqual(got[1].response.response.updatedInput.answers, { "Which one?": "B" });
  assert.equal(plan.kind, "plan"); assert.equal(plan.detail, "1. Do it");
  assert.deepEqual(got[2].response.response.updatedPermissions, [{ type: "setMode", mode: "default", destination: "session" }], "an approved plan still asks before each change");
  assert.equal(args[args.indexOf("--resume") + 1], "session-0");
});
test("work can be stopped, questions can be withdrawn, and odd settings fall back to asking", unix, async t => {
  const log = standIn(t, "stop-bin", 'if (count === 1) { may("a", "Write", { file_path: "/elsewhere/x", content: "y".repeat(9000) }); send({ type: "control_cancel_request", request_id: "a" }); may("b", "Bash", { command: "sleep 9" }); }');
  const { seen, running, questions } = await handOver("Go", { model: "$(touch x)", effort: "high; x", mode: "bypassPermissions", resume: "--dangerously" }); t.after(() => running.stop()); // Otherwise a failure would leave the stand-in running, and the tests would never end.
  for (let tries = 0; questions().length < 2 && tries < 600; tries += 1) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(questions()[0].title, "Write /elsewhere/x?", "a place outside the project is shown in full"); assert.match(questions()[0].detail, /3,000 more characters are not shown$/);
  assert.deepEqual(seen.at(-2), ["withdrawn", "a"]); assert.equal(running.answer("a", { allow: true }), false, "a withdrawn question cannot be allowed");
  running.stop();
  assert.deepEqual(await running.done, { text: "" });
  assert.equal(running.answer("b", { allow: true }), false);
  const { args } = log();
  assert.equal(args[args.indexOf("--permission-mode") + 1], "manual"); assert.ok(!args.some(arg => /touch|; x|bypass|dangerously|^--(?:model|effort|resume)$/.test(arg)));
});
test("a failure of the agent is explained, and nothing starts in a workspace that is not trusted", unix, async t => {
  standIn(t, "fail-bin", 'finish("Credit balance is too low", { is_error: true });');
  await assert.rejects((await handOver("Go", {})).running.done, /Claude Code said: Credit balance is too low/);
  vscode.workspace.isTrusted = false;
  await assert.rejects(handOver("Go", {}), /Trust this workspace/);
});
test("the sandbox button writes the isolated command into a terminal and does not start it", async t => {
  const place = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-button-")));
  t.after(() => fs.rmSync(place, { recursive: true, force: true }));
  const context = { ...vscode.context, extensionUri: vscode.Uri.file(path.join(__dirname, "..")), extension: { packageJSON: { version: "0.1.0" } } };
  const host = new project.Project(context, vscode.Uri.file(place), "architecture.revim"), sent = async message => { vscode.asked.length = 0; assert.ok(project.isProjectMessage(message)); await host.handle(message); return vscode.asked.find(item => item.kind === "terminal").detail; };
  const plain = await sent({ type: "prepareRun", flowId: "flow:careful" });
  assert.equal(plain.run, false); assert.doesNotMatch(plain.text, /--sandbox/);
  const isolated = await sent({ type: "prepareRun", flowId: "flow:careful", sandbox: true });
  assert.equal(isolated.name, "Revim sandbox"); assert.equal(isolated.run, false, "the person presses Enter"); assert.match(isolated.text, / run careful --sandbox --do ""$/);
  fs.writeFileSync(path.join(place, "package-lock.json"), "{}");
  assert.match((await sent({ type: "prepareRun", flowId: "flow:careful", sandbox: true })).text, / --sandbox --install --do ""$/);
  assert.equal(project.isProjectMessage({ type: "prepareRun", flowId: "flow:careful", sandbox: "; rm" }), false);
});
test("in the side bar Claude Code leads to the chat, and other agents to a terminal", () => {
  const rows = state => connections.connectionRows({ type: "connections", agents: [], ...state }).map(row => [row.label, row.command]), agentAt = name => ({ name, connectedAt: "2026-12-26T10:00:00Z" });
  const model = ["Model for questions", "revim.chooseAi"], chat = ["Claude Code", "revim.openChat"];
  assert.deepEqual(rows({ canStartAgent: true }), [chat, ["Another agent", "revim.connectAgent"], model]);
  assert.deepEqual(rows({ canStartAgent: true, agents: [agentAt("Claude Code"), agentAt("Codex")] }), [chat, ["Codex", "revim.startAgent"], model]);
  assert.deepEqual(rows({ canStartAgent: true, waiting: "Claude Code" }), [chat, model]);
  assert.deepEqual(rows({ canStartAgent: true, waiting: "Codex" }), [chat, ["Codex", "revim.startAgent"], model]);
  assert.deepEqual(rows({}), [["Coding agent", "revim.connectAgent"], model], "without Claude Code here nothing promises a chat");
});
test("a conversation remembers suggestions and what became of them, within limits and permissions", async () => {
  const kept = new Map(), storage = { get: key => kept.get(key), update: async (key, value) => { if (value === undefined) kept.delete(key); else kept.set(key, value); }, keys: () => [...kept.keys()] };
  const talk = new conversation.Conversation(storage, "map"), say = (id, more = {}) => talk.add({ id, question: `Question ${id}`, answer: `Answer ${id}`, outcome: "answered", ...more });
  await say("a", { changes: ["Renamed Pay to Payments."], outcome: "suggested" });
  assert.match(talk.describe(true), /Reader: Question a\nYou: Answer a\nYou suggested these map changes:\n- Renamed Pay to Payments\.\nThe reader has not applied this\./);
  await talk.applied("a");
  assert.match(new conversation.Conversation(storage, "map").describe(true), /The reader applied this/, "it survives a reload");
  await say("b", { source: true });
  assert.doesNotMatch(talk.describe(false), /Question b/, "an answer that may quote source stays out when only the map may be sent");
  for (let index = 0; index < 20; index += 1) await say(`n${index}`, { answer: "x".repeat(5000) });
  const text = talk.describe(true);
  assert.ok(text.length <= 12_000); assert.match(text, /Question n19/); assert.doesNotMatch(text, /Question a/);
  assert.equal(kept.get("revim.conversation:map").length, 12);
  assert.equal(new conversation.Conversation(storage, "other").describe(true), "", "maps do not share a conversation");
  kept.set("else", 1);
  await conversation.forgetConversations(storage);
  assert.deepEqual([...kept.keys()], ["else"]);
  const task = { id: "1", title: "Add refunds", author: "Agent", startedAt: "2026-12-01T00:00:00Z" };
  assert.equal(conversation.finishedWork([task]), "");
  assert.match(conversation.finishedWork([{ ...task, finishedAt: "2026-12-02T00:00:00Z", changeset: { headline: "2 files changed" } }]), /Add refunds \(Agent, 2026-12-02\)\. 2 files changed/);
});
test("an update is installed only when it is newer, published here and unchanged", async t => {
  const { createHash } = require("node:crypto"), content = Buffer.from("a packaged extension"), sha = createHash("sha256").update(content).digest("hex");
  const release = (version, more = {}) => ({ tag_name: `v${version}`, assets: [{ name: "revim-vscode.vsix", digest: `sha256:${sha}`, browser_download_url: `https://github.com/medevilunknown/revim/releases/download/v${version}/revim-vscode.vsix` }], ...more });
  assert.equal(update.isNewer("0.1.1798290435", "0.1.1798290160"), true); assert.equal(update.isNewer("0.2.0", "0.1.1798290160"), true);
  for (const [a, b] of [["0.1.5", "0.1.5"], ["0.1.4", "0.1.5"], ["latest", "0.1.0"], ["0.1", "0.0.1"]]) assert.equal(update.isNewer(a, b), false);
  assert.ok(update.readRelease(release("0.1.2")));
  const other = release("0.1.2"); other.assets[0].browser_download_url = "https://example.com/revim-vscode.vsix";
  const unsigned = release("0.1.2"); delete unsigned.assets[0].digest;
  for (const bad of [null, {}, other, unsigned, release("0.1.2", { draft: true }), release("0.1.2", { prerelease: true }), release("../0.1.2")]) assert.equal(update.readRelease(bad), undefined);

  const extensions = fs.mkdtempSync(path.join(folder, "extensions-")), requests = [], installed = [];
  const context = { ...vscode.context, extensionMode: 1, extension: { packageJSON: { version: "0.1.100" } }, extensionUri: vscode.Uri.file(path.join(extensions, "revim.revim-vscode-0.1.100")), globalStorageUri: vscode.Uri.file(path.join(extensions, "storage")) };
  vscode.onCommand = file => { installed.push([file.fsPath, fs.readFileSync(file.fsPath, "utf8")]); }; t.after(() => { delete vscode.onCommand; });
  const updater = (version, body = content) => new update.Updater(context, async (url, options) => { requests.push([url, options]); return url.includes("api.github.com") ? Response.json(release(version)) : new Response(body); });
  assert.match(await updater("0.1.100").check(), /up to date/); assert.equal(requests.length, 1);
  await assert.rejects(updater("0.1.101", Buffer.from("something else")).check(), /checksum/); assert.equal(installed.length, 0);
  assert.match(await updater("0.1.101").check(), /0\.1\.101 is installed/);
  assert.equal(installed[0][1], "a packaged extension"); assert.equal(fs.existsSync(installed[0][0]), false, "the download is removed");
  assert.doesNotMatch(JSON.stringify(requests), new RegExp(`Shop|${path.basename(folder)}`), "nothing about the project is sent");
  fs.mkdirSync(path.join(extensions, "revim.revim-vscode-0.1.101"));
  const before = requests.length; await updater("0.1.101").check(); assert.equal(requests.length, before + 1, "an installed version is not downloaded again");
  assert.equal(updater("0.1.101").wanted(), false, "it does not ask again right away");
});
