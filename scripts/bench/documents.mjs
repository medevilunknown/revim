// RB-13: does Revim name the sentence that a change left behind? Usage: node scripts/bench/documents.mjs <git folders...> [--commits 200] [--list]
// Real history gives the answer. "Put back": where one commit changed code and documents, the documents are put back to how they were, and
// a reported line is right when the author corrected it in that commit. "As it was": every commit as it is, where a reported line is right
// when somebody corrected it later. Reads Git objects only. Nothing in the projects is run or written.
import { execFile, execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isConfigFile, isDocument, isIgnoredPath, isSettingsFile, languageSet, settingsChanges, sourceChanges, staleDocuments } from "../../packages/analyzer/out/index.js";

const args = process.argv.slice(2), at = args.indexOf("--commits"), most = at < 0 ? 200 : Number(args.splice(at, 2)[1]), list = args.includes("--list"), only = args.indexOf("--only") < 0 ? undefined : args.splice(args.indexOf("--only"), 2)[1], folders = args.filter(item => !item.startsWith("--"));
if (!folders.length) throw new Error("Give one or more folders with a Git history");

function measure(folder, back) {
  const git = (input, ...rest) => execFileSync("git", ["-C", folder, "--no-pager", ...rest], { input, maxBuffer: 1e9, stdio: ["pipe", "pipe", "pipe"] }), languages = languageSet([]);
  const isCode = file => !isIgnoredPath(file) && !isDocument(file) && Boolean(isSettingsFile(file) || isConfigFile(path.basename(file)) && !/^readme/i.test(path.basename(file)) || languages.of(file)), isData = file => isSettingsFile(file) && !languages.of(file);
  const tree = commit => new Map(git("", "ls-tree", "-r", "-z", commit).toString().split("\0").flatMap(entry => { const match = /^100\d+ blob (\w+)\t([\s\S]+)$/.exec(entry); return match ? [[match[2], match[1]]] : []; }));
  const texts = new Map(), load = ids => {
    const wanted = [...new Set(ids)].filter(id => !texts.has(id)); if (!wanted.length) return;
    const output = git(`${wanted.join("\n")}\n`, "cat-file", "--batch"); let from = 0;
    for (const id of wanted) { const end = output.indexOf(10, from), size = Number(output.subarray(from, end).toString().split(" ")[2]); texts.set(id, size > 2e6 ? "" : output.subarray(end + 1, end + 1 + size).toString()); from = end + size + 2; }
  };
  const lines = text => new Set(text.split("\n").map(line => line.trim())), result = { commits: 0, told: 0, right: 0, others: [] };
  for (const commit of git("", "log", "--no-merges", "--format=%H", "-n", "6000").toString().trim().split("\n")) {
    if (result.commits >= most) break;
    let names; try { names = git("", "diff", "--no-renames", "--name-only", "-z", `${commit}~1`, commit).toString().split("\0").filter(Boolean); } catch { continue; }
    const changed = names.filter(isCode); if (!changed.length || changed.length > 150 || back && !names.some(isDocument)) continue;
    result.commits += 1;
    const [old, now] = [`${commit}~1`, commit].map(tree), documents = (back ? names : [...now.keys()]).filter(file => isDocument(file) && old.has(file) && now.has(file)), code = [old, now].map(files => [...files.keys()].filter(isCode));
    load([...documents.flatMap(file => [old.get(file), now.get(file)]), ...code[0].map(file => old.get(file)), ...code[1].map(file => now.get(file))]);
    const read = (files, chosen) => chosen.map(file => ({ path: file, content: texts.get(files.get(file)) })), differs = file => old.get(file) !== now.get(file);
    const part = test => [read(old, code[0].filter(file => differs(file) && test(file))), read(now, code[1].filter(file => differs(file) && test(file)))];
    const changes = { ...sourceChanges(...part(file => !isData(file)), () => "same"), ...settingsChanges(...part(isData)) };
    const found = staleDocuments(documents.map(file => ({ path: file, before: texts.get(old.get(file)), after: texts.get((back ? old : now).get(file)) })), read(old, code[0]), read(now, code[1]), changes, { was: file => old.has(file), is: file => now.has(file) });
    for (const [file, stale] of Object.entries(found)) {
      let later = ""; if (back) later = texts.get(now.get(file)); else try { later = git("", "show", `HEAD:${file}`).toString(); } catch { /* The document is gone too. */ }
      const there = lines(later), text = texts.get((back ? old : now).get(file)).split("\n");
      for (const item of stale) { result.told += 1; if (!there.has(text[item.line - 1].trim())) result.right += 1; else result.others.push(`${commit.slice(0, 9)} ${file}:${item.line} ${item.what} ${item.name}${item.before ? ` ${item.before} -> ${item.after}` : ""}${item.loose ? " (loose)" : ""} | ${item.text.slice(0, 100)}`); }
    }
  }
  return result;
}

if (only) console.log(JSON.stringify(measure(folders[0], only === "back")));
else {
  // Each project and question is a process of its own, and one processor is left to the rest of the computer.
  const jobs = folders.flatMap(folder => ["back", "was"].map(kind => ({ folder, kind }))), sums = { back: { commits: 0, told: 0, right: 0 }, was: { commits: 0, told: 0, right: 0 } };
  const next = async () => { for (let job; (job = jobs.shift());) {
    const { folder, kind } = job, out = await new Promise((resolve, reject) => execFile(process.execPath, [fileURLToPath(import.meta.url), folder, "--commits", String(most), "--only", kind], { maxBuffer: 1e9 }, (error, text) => error ? reject(error) : resolve(JSON.parse(text))));
    for (const key of ["commits", "told", "right"]) sums[kind][key] += out[key];
    console.log(`${path.basename(folder)}, ${kind === "back" ? "put back" : "as it was"}: ${out.commits} commits, ${out.told} reported, ${out.right} corrected${kind === "back" ? " in the same commit" : " later"}`);
    if (list) for (const item of out.others) console.log(`  not corrected: ${item}`);
  } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, os.availableParallelism() - 1)) }, next));
  console.log(JSON.stringify(sums));
}
