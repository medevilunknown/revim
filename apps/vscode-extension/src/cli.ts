import * as fs from "node:fs";
import * as path from "node:path";
import {
  analyzeSources,
  isCompatibleDocument,
  mergeGeneratedDocument,
  type GeneratedDocument,
  type SourceInput
} from "./analyzer";

const supportedExtensions = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"]);
const ignoredDirectories = new Set([
  ".git",
  ".next",
  ".nuxt",
  ".turbo",
  ".venv",
  "build",
  "coverage",
  "dist",
  "node_modules",
  "out",
  "target",
  "vendor"
]);
const maxSourceFiles = 5000;

function collectSources(root: string): {
  sources: SourceInput[];
  configFiles: SourceInput[];
  truncated: boolean;
} {
  const sources: SourceInput[] = [];
  const configFiles: SourceInput[] = [];
  let truncated = false;

  const visit = (directory: string, relativeDirectory: string): void => {
    const entries = fs.readdirSync(directory, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      if (truncated) return;
      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) {
          visit(path.join(directory, entry.name), path.posix.join(relativeDirectory, entry.name));
        }
      } else if (entry.isFile() && supportedExtensions.has(path.extname(entry.name).toLowerCase())) {
        if (sources.length === maxSourceFiles) {
          truncated = true;
          return;
        }
        const relativePath = path.posix.join(relativeDirectory, entry.name);
        sources.push({
          path: relativePath,
          content: fs.readFileSync(path.join(directory, entry.name), "utf8")
        });
      } else if (entry.isFile() && /^(?:tsconfig|jsconfig)\.json$/.test(entry.name)) {
        configFiles.push({
          path: path.posix.join(relativeDirectory, entry.name),
          content: fs.readFileSync(path.join(directory, entry.name), "utf8")
        });
      }
    }
    if (truncated) return;
  };

  visit(root, "");
  return { sources, configFiles, truncated };
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (typeof value !== "object" || value === null) return value;
  return Object.keys(value).sort().reduce<Record<string, unknown>>((result, key) => {
    result[key] = stable((value as Record<string, unknown>)[key]);
    return result;
  }, {});
}

function main(args: string[]): void {
  if (args.includes("--help") || args.includes("-h")) {
    console.log("Usage: node analyze-cli.cjs [--force] [workspace-folder]");
    console.log("Analyzes TypeScript/JavaScript files and writes architecture.revim.");
    return;
  }

  const force = args.includes("--force");
  const paths = args.filter(argument => argument !== "--force");
  if (paths.length > 1) throw new Error("Provide at most one workspace folder.");

  const root = fs.realpathSync(path.resolve(paths[0] ?? process.cwd()));
  if (!fs.statSync(root).isDirectory()) throw new Error(`Not a directory: ${root}`);
  const outputPath = path.join(root, "architecture.revim");
  if (fs.existsSync(outputPath) && !force) {
    throw new Error("architecture.revim already exists. Use --force to regenerate and preserve compatible manual content.");
  }

  const { sources, configFiles, truncated } = collectSources(root);
  if (sources.length === 0) {
    throw new Error("No TypeScript or JavaScript source files were found.");
  }

  const generated = analyzeSources(path.basename(root), sources, configFiles);
  let previous: Partial<GeneratedDocument> | undefined;
  if (fs.existsSync(outputPath)) {
    const content = fs.readFileSync(outputPath, "utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch (error) {
      throw new Error(`Existing architecture.revim is invalid JSON and was left unchanged: ${errorMessage(error)}`);
    }
    if (!isCompatibleDocument(parsed)) {
      throw new Error("Existing architecture.revim is not a compatible Revim 1.0 document and was left unchanged.");
    }
    previous = parsed;
  }

  const document = mergeGeneratedDocument(generated, previous);
  const temporaryPath = path.join(root, `.architecture.revim.${process.pid}.tmp`);
  try {
    fs.writeFileSync(temporaryPath, `${JSON.stringify(stable(document), null, 2)}\n`, { flag: "wx" });
    fs.renameSync(temporaryPath, outputPath);
  } catch (error) {
    if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
    throw error;
  }

  console.log(`Created ${outputPath}`);
  console.log(`Analyzed ${sources.length} TypeScript/JavaScript files; found ${generated.relationships.length} import relationships.`);
  if (truncated) console.log(`Analysis was limited to the first ${maxSourceFiles} files.`);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`Revim analysis failed: ${errorMessage(error)}`);
    process.exitCode = 1;
  }
}
