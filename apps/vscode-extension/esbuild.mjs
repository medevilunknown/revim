// Bundles the extension, the command line and MCP server, and the shared editor. Works in any shell.
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { writeNotices } from "./notices.mjs";

const { version } = JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8"));
const shared = { absWorkingDir: import.meta.dirname, bundle: true, minify: true, metafile: true, logLevel: "warning" };
const node = { ...shared, platform: "node", format: "cjs", target: "node20" };
const browser = { ...shared, format: "iife", target: "es2022" };
const results = await Promise.all([
  build({ ...node, entryPoints: ["src/extension.ts"], external: ["vscode"], outfile: "out/extension.js" }),
  build({ ...node, entryPoints: ["../../packages/cli/src/cli.ts"], define: { REVIM_VERSION: JSON.stringify(version) }, outfile: "out/revim.cjs" }),
  build({ ...browser, entryPoints: ["../../packages/editor/src/hosts/vscode.ts"], outfile: "out/editor.js" }),
  build({ ...browser, entryPoints: ["../../packages/editor/src/hosts/static.ts"], outfile: "out/viewer.js" }),
  build({ ...browser, entryPoints: ["../../packages/editor/src/hosts/program.ts"], outfile: "out/program.js" }),
  build({ ...shared, entryPoints: ["../../packages/editor/styles/editor.css"], outfile: "out/editor.css" })
]);
writeNotices(results.map(result => result.metafile));
