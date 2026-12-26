// Writes THIRD-PARTY-NOTICES.txt from what esbuild really put in the bundles.
// Fails when a bundled library has no licence text, so a new dependency cannot ship without one.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = import.meta.dirname;
const text = file => readFileSync(file, "utf8").replace(/\r\n/g, "\n").trim();
// Texts for libraries that do not ship their own, or that another library has compiled into its files.
const kept = name => {
  const file = join(root, "licenses", `${name.replace("/", "__")}.txt`);
  if (!existsSync(file)) throw new Error(`${name} is bundled but has no licence text. Add ${file}.`);
  return text(file);
};
// Source copied into another library's own folders, which no package list mentions.
const copied = [
  { path: "@anthropic-ai/sdk/internal/qs/", name: "neoqs (from qs)", text: library => text(join(library, "src/internal/qs/LICENSE.md")) },
  { path: "@anthropic-ai/sdk/_vendor/partial-json-parser/", name: "partial-json-parser", text: () => kept("partial-json-parser") }
];

export function writeNotices(metafiles) {
  const found = new Map();
  const add = (name, version, inside, body) => found.set(`${name}@${version}`, { title: `${name}${version ? ` ${version}` : ""}${inside ? ` (included in ${inside})` : ""}`, body });
  for (const { outputs } of metafiles) for (const { inputs } of Object.values(outputs)) for (const [input, { bytesInOutput }] of Object.entries(inputs)) {
    const library = bytesInOutput && /^.*node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(input)?.[0];
    if (!library) continue;
    const folder = resolve(root, library);
    const { name, version, license } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
    if (!found.has(`${name}@${version}`)) {
      const files = readdirSync(folder).filter(file => /^(licen[cs]e|notice|copying|thirdpartynotice)/i.test(file)).sort();
      add(name, version, "", `Licence: ${license}\n\n${files.length ? files.map(file => text(join(folder, file))).join("\n\n") : kept(name)}`);
    }
    for (const item of copied) if (input.includes(item.path)) add(item.name, "", name, item.text(folder));
    // Bundlers leave a marker such as "#region ../node_modules/.pnpm/ajv@8.18.0/node_modules/ajv/..." for each library they compile in.
    for (const [, inner, id] of readFileSync(resolve(root, input), "utf8").matchAll(/#region \S*node_modules\/((?:@[^/\s]+\/)?[^/\s]+)\/\S*/g).map(match => [match[0], match[1], /\.pnpm\/([^/\s]+)/.exec(match[0])?.[1] ?? ""])) {
      add(inner, /^@?[^@]+@([^_(]+)/.exec(id)?.[1] ?? "", name, kept(inner));
    }
  }
  const items = [...found.values()].sort((a, b) => a.title < b.title ? -1 : 1);
  const line = "=".repeat(80);
  writeFileSync(join(root, "THIRD-PARTY-NOTICES.txt"), `Third-party notices for Revim

Revim is licensed under Apache-2.0. It includes the software listed here, under
the licences that follow. The build writes this file from the finished bundles.

${items.map(item => `- ${item.title}`).join("\n")}

${items.map(item => `${line}\n${item.title}\n${line}\n\n${item.body}\n`).join("\n")}`);
}
