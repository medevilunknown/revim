// RB-14: does Revim name the work that nobody asked for? Usage: node scripts/bench/scope.mjs <git folders...> [--commits 40] [--list]
// Real history gives the answer. The message of one commit is the request. "Alone": only that commit was made, and whatever is reported is
// counted as wrong. "With another": the files of a later commit changed too, and they are what should be reported. Both are asked twice: with
// the message as the request, and as if a person had selected the file that changed most. Reads Git objects only. Nothing is run or written.
import { execFile, execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeSources, isConfigFile, isIgnoredPath, isSettingsFile, languageSet, sourceChanges } from "../../packages/analyzer/out/index.js";
import { GraphIndex, beyondScope, compareMaps, readScope } from "../../packages/core/out/index.js";

const args = process.argv.slice(2), at = args.indexOf("--commits"), most = at < 0 ? 40 : Number(args.splice(at, 2)[1]), list = args.includes("--list"), one = args.includes("--one"), folders = args.filter(item => !item.startsWith("--"));
if (!folders.length) throw new Error("Give one or more folders with a Git history");
const empty = () => ({ asked: 0, read: 0, told: 0, right: 0, wrong: 0 }), KEYS = ["message, alone", "message, with another", "selected, alone", "selected, with another"];

function measure(folder) {
  const git = (input, ...rest) => execFileSync("git", ["-C", folder, "--no-pager", ...rest], { input, maxBuffer: 1e9, stdio: ["pipe", "pipe", "pipe"] }), languages = languageSet([]), cache = new Map();
  const isCode = file => !isIgnoredPath(file) && Boolean(languages.of(file)) && !(isSettingsFile(file) && !languages.of(file)), isConfig = file => !isIgnoredPath(file) && isConfigFile(path.basename(file));
  const tree = commit => new Map(git("", "ls-tree", "-r", "-z", commit).toString().split("\0").flatMap(entry => { const match = /^100\d+ blob (\w+)\t([\s\S]+)$/.exec(entry); return match && (isCode(match[2]) || isConfig(match[2])) ? [[match[2], match[1]]] : []; }));
  const texts = new Map(), load = ids => {
    const wanted = [...new Set(ids)].filter(id => !texts.has(id)); if (!wanted.length) return;
    const output = git(`${wanted.join("\n")}\n`, "cat-file", "--batch"); let from = 0;
    for (const id of wanted) { const end = output.indexOf(10, from), size = Number(output.subarray(from, end).toString().split(" ")[2]); texts.set(id, size > 1e6 ? "" : output.subarray(end + 1, end + 1 + size).toString()); from = end + size + 2; }
  };
  const commits = git("", "log", "--no-merges", "--format=%H%x1f%P%x1f%B%x1e", "-n", "4000").toString().split("\x1e").map(item => item.trim()).filter(Boolean).flatMap(item => {
    const [id, parent, message] = item.split("\x1f"); return parent && !/^(?:bump|release|merge|revert|v?\d+\.\d+)\b/i.test(message) ? [{ id, parent: parent.split(" ")[0], message: message.replace(/^[\w -]+-by: .*$/gim, "") }] : [];
  });
  const isTestPath = file => /(?:^|\/)(?:tests?|__tests__|testing|spec|testdata|fixtures?|examples?|_?examples|docs?|docs_src|benchmarks?|bench)\//i.test(file) || /[._-](?:test|spec|test-d)\.\w+$|_test\.\w+$|(?:^|\/)(?:test_|conftest)[^/]*$/i.test(file);
  const filesOf = commit => { try { return git("", "diff", "--no-renames", "--name-only", "-z", commit.parent, commit.id).toString().split("\0").filter(Boolean); } catch { return []; } };
  const good = []; for (const commit of commits) { if (good.length >= most * 2 + 10) break; const files = filesOf(commit).filter(isCode), code = files.filter(file => !isTestPath(file)); if (code.length && files.length <= 60) good.push({ ...commit, files, code }); }
  const compare = (old, now) => {
    load([...old.values(), ...now.values()]);
    const read = (files, test) => [...files].filter(([file]) => test(file)).map(([file, id]) => ({ path: file, content: texts.get(id) }));
    const map = files => analyzeSources("project", read(files, isCode), read(files, isConfig), { cache, languages }), [before, after] = [old, now].map(map);
    const differ = (files, others) => new Map([...files].filter(([file, id]) => others.get(file) !== id)), prints = new Map(after.nodes.map(node => [node.id, node.sources?.find(source => !source.symbol)?.fingerprint]));
    const code = sourceChanges(read(differ(old, now), isCode), read(differ(now, old), isCode), file => prints.get(`file:${file}`));
    const parts = [], collect = areas => { for (const area of areas) { parts.push(...area.parts); collect(area.areas); } }; collect(compareMaps(before, after, { code }).areas);
    return { before: new GraphIndex(before), after: new GraphIndex(after), parts: parts.filter(part => after.nodes.some(node => node.id === part.nodeId) || before.nodes.some(node => node.id === part.nodeId)), code };
  };
  const sums = Object.fromEntries(KEYS.map(key => [key, empty()])), notes = [];
  good.slice(0, most).forEach((commit, position) => {
    const [old, now] = [tree(commit.parent), tree(commit.id)], sizes = git("", "diff", "--no-renames", "--numstat", commit.parent, commit.id).toString().split("\n").map(line => line.split("\t")).filter(([, , file]) => commit.code.includes(file)).map(([plus, less, file]) => ({ file, size: Number(plus) + Number(less) })).sort((a, b) => b.size - a.size);
    // The next commit that shares no file with this one, and is not right beside it.
    const other = good.slice(position + 5).find(item => !item.files.some(file => commit.files.includes(file)) && item.code.some(file => !old.has(file) || true));
    const ask = (kind, result, foreign) => {
      for (const way of ["message", "selected"]) {
        const sum = sums[`${way}, ${kind}`], scope = way === "message" ? readScope(result.before, commit.message, "agent") : sizes.length ? { by: "person", parts: [{ id: `file:${sizes[0].file}`, }] } : undefined;
        sum.asked += 1; const found = scope?.parts.length ? beyondScope(result.before, result.after, result.parts, scope) : undefined; if (!found) continue;
        sum.read += 1; const files = found.flatMap(item => item.parts.map(part => part.path)), theirs = files.filter(file => foreign.has(file)), ours = files.filter(file => !foreign.has(file) && !isTestPath(file));
        if (files.length) sum.told += 1; if (theirs.length) sum.right += 1; if (ours.length) { sum.wrong += 1; if (kind === "alone") notes.push(`${way}: ${commit.id.slice(0, 9)} ${commit.message.split("\n")[0].slice(0, 90)} | ${ours.slice(0, 4).join(", ")} | about ${scope.parts.slice(0, 4).map(part => `${part.id}${part.word ? ` (${part.word})` : ""}`).join(", ")}`); }
      }
    };
    ask("alone", compare(old, now), new Set());
    if (!other) return;
    const [wasThen, isThen] = [tree(other.parent), tree(other.id)], mix = (base, from) => { const files = new Map(base); for (const file of other.files) if (from.has(file)) files.set(file, from.get(file)); else files.delete(file); return files; };
    ask("with another", compare(mix(old, wasThen), mix(now, isThen)), new Set(other.files));
  });
  return { sums, notes };
}

if (one) console.log(JSON.stringify(measure(folders[0])));
else {
  const jobs = [...folders], total = Object.fromEntries(KEYS.map(key => [key, empty()]));
  const next = async () => { for (let folder; (folder = jobs.shift());) {
    const out = await new Promise((resolve, reject) => execFile(process.execPath, [fileURLToPath(import.meta.url), folder, "--commits", String(most), "--one"], { maxBuffer: 1e9 }, (error, text) => error ? reject(error) : resolve(JSON.parse(text))));
    for (const key of KEYS) for (const name of Object.keys(total[key])) total[key][name] += out.sums[key][name];
    console.log(`${path.basename(folder)}: ${KEYS.map(key => { const { asked, read, right, wrong } = out.sums[key]; return `${key}: ${asked}/${read}, ${key.endsWith("alone") ? `${wrong} wrong` : `${right} right`}`; }).join("; ")}`);
    if (list) for (const note of out.notes) console.log(`  ${note}`);
  } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(7, os.availableParallelism() - 1)) }, next));
  console.log(JSON.stringify(total, null, 1));
}
