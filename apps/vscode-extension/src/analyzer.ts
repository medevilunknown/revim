import * as path from "node:path";
import ts from "typescript";

export interface SourceInput {
  path: string;
  content: string;
}

interface ImportReference {
  specifier: string;
  line: number;
}

interface PathAliasConfig {
  directory: string;
  baseUrl: string;
  paths: Record<string, string[]>;
}

interface RevimNode {
  id: string;
  kind: "product" | "feature" | "component" | "service" | "data" | "event" | "external";
  title: string;
  summary?: string;
  position: { x: number; y: number };
  sources?: Array<{ path: string; line?: number }>;
  verified: "verified";
  tags: string[];
}

interface RevimRelationship {
  id: string;
  source: string;
  target: string;
  kind: "uses" | "contains" | "depends-on" | "reads" | "writes" | "sends" | "receives";
  sourcePort?: "top" | "right" | "bottom" | "left";
  targetPort?: "top" | "right" | "bottom" | "left";
  evidence: string[];
}

export interface GeneratedDocument {
  schema: "https://revim.dev/schemas/revim.schema.json";
  formatVersion: "1.0";
  project: { name: string; description?: string };
  nodes: RevimNode[];
  relationships: RevimRelationship[];
  views: unknown[];
  annotations: Array<{ id: string; nodeId?: string; text: string }>;
}

function normalizeSourcePath(sourcePath: string): string {
  const normalized = sourcePath.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) {
    throw new Error(`Source path must be workspace-relative: ${sourcePath}`);
  }
  const parts: string[] = [];
  for (const part of normalized.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") throw new Error(`Source path escapes the workspace: ${sourcePath}`);
    parts.push(part);
  }
  return parts.join("/");
}

function scriptKind(fileName: string): ts.ScriptKind {
  if (fileName.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (fileName.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (/\.(?:mjs|cjs|js)$/.test(fileName)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function collectImports(fileName: string, content: string): ImportReference[] {
  const source = ts.createSourceFile(
    fileName,
    content,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(fileName)
  );
  const imports: ImportReference[] = [];
  const add = (specifierNode: ts.Expression | undefined) => {
    if (!specifierNode || !ts.isStringLiteralLike(specifierNode)) return;
    imports.push({
      specifier: specifierNode.text,
      line: source.getLineAndCharacterOfPosition(specifierNode.getStart(source)).line + 1
    });
  };

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      add(node.moduleSpecifier);
    } else if (ts.isCallExpression(node) && node.arguments.length === 1) {
      const argument = node.arguments[0];
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        add(argument);
      } else if (
        ts.isIdentifier(node.expression) &&
        node.expression.text === "require"
      ) {
        add(argument);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return imports;
}

const extensions = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];

function resolveSourcePath(base: string, knownPaths: Set<string>): string | undefined {
  const candidates = [base];
  const extension = path.posix.extname(base);
  if (extension === ".js" || extension === ".mjs" || extension === ".cjs") {
    const stem = base.slice(0, -extension.length);
    candidates.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.cts`);
  } else if (extension === ".jsx") {
    candidates.push(`${base.slice(0, -extension.length)}.tsx`);
  } else if (!/\.[^/]+$/.test(base)) {
    candidates.push(...extensions.map(extension => `${base}${extension}`));
    candidates.push(...extensions.map(extension => `${base}/index${extension}`));
  }
  return candidates.find(candidate => knownPaths.has(candidate));
}

function parsePathAliasConfigs(configFiles: SourceInput[]): PathAliasConfig[] {
  return configFiles.flatMap(configFile => {
    const parsed = ts.parseConfigFileTextToJson(configFile.path, configFile.content);
    if (parsed.error) {
      throw new Error(
        `Could not parse ${configFile.path}: ${ts.flattenDiagnosticMessageText(parsed.error.messageText, "\n")}`
      );
    }
    const compilerOptions = parsed.config?.compilerOptions;
    if (!compilerOptions || typeof compilerOptions !== "object" || Array.isArray(compilerOptions)) {
      return [];
    }
    const configuredPaths = (compilerOptions as Record<string, unknown>).paths;
    if (!configuredPaths || typeof configuredPaths !== "object" || Array.isArray(configuredPaths)) {
      return [];
    }
    const directory = path.posix.dirname(configFile.path);
    const configuredBaseUrl = (compilerOptions as Record<string, unknown>).baseUrl;
    const baseUrl = typeof configuredBaseUrl === "string"
      ? path.posix.normalize(path.posix.join(directory, configuredBaseUrl))
      : directory;
    const paths = Object.entries(configuredPaths).reduce<Record<string, string[]>>((result, [key, value]) => {
      if (Array.isArray(value) && value.every(target => typeof target === "string")) {
        result[key] = value;
      }
      return result;
    }, {});
    return Object.keys(paths).length ? [{ directory, baseUrl, paths }] : [];
  }).sort((left, right) => right.directory.length - left.directory.length);
}

function pathAliasTarget(
  importer: string,
  specifier: string,
  knownPaths: Set<string>,
  configs: PathAliasConfig[]
): string | undefined {
  const applicableConfigs = configs.filter(candidate =>
    candidate.directory === "." ||
    importer.startsWith(`${candidate.directory}/`)
  );
  for (const config of applicableConfigs) {
    const patterns = Object.keys(config.paths).sort((left, right) => {
      const leftPrefix = left.split("*", 1)[0].length;
      const rightPrefix = right.split("*", 1)[0].length;
      return rightPrefix - leftPrefix;
    });
    for (const pattern of patterns) {
      const wildcard = pattern.indexOf("*");
      let capture: string | undefined;
      if (wildcard < 0) {
        if (specifier !== pattern) continue;
        capture = "";
      } else {
        const prefix = pattern.slice(0, wildcard);
        const suffix = pattern.slice(wildcard + 1);
        if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) continue;
        const end = suffix.length ? specifier.length - suffix.length : specifier.length;
        capture = specifier.slice(prefix.length, end);
      }
      for (const target of config.paths[pattern]) {
        const substituted = wildcard < 0 ? target : target.replace("*", capture);
        const resolved = path.posix.normalize(path.posix.join(config.baseUrl, substituted));
        if (resolved === ".." || resolved.startsWith("../") || path.posix.isAbsolute(resolved)) continue;
        const match = resolveSourcePath(resolved, knownPaths);
        if (match) return match;
      }
    }
  }
  return undefined;
}

function externalPackageName(specifier: string): string {
  if (specifier.startsWith("node:")) return specifier;
  const segments = specifier.split("/");
  return specifier.startsWith("@")
    ? segments.slice(0, 2).join("/")
    : segments[0];
}

function connectedNodeClusters(
  nodes: RevimNode[],
  relationships: RevimRelationship[]
): string[][] {
  const adjacency = new Map<string, Set<string>>(
    nodes.map(node => [node.id, new Set<string>()] as const)
  );
  relationships.forEach(relationship => {
    adjacency.get(relationship.source)?.add(relationship.target);
    adjacency.get(relationship.target)?.add(relationship.source);
  });

  const degree = (id: string) => adjacency.get(id)?.size ?? 0;
  const seeds = [...nodes].sort((left, right) =>
    degree(right.id) - degree(left.id) || left.id.localeCompare(right.id)
  );
  const visited = new Set<string>();
  const clusters: string[][] = [];

  seeds.forEach(seed => {
    if (visited.has(seed.id)) return;
    const queue = [seed.id];
    const cluster: string[] = [];
    visited.add(seed.id);
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor];
      cluster.push(current);
      const neighbors = [...(adjacency.get(current) ?? [])]
        .filter(id => !visited.has(id))
        .sort((left, right) => degree(right) - degree(left) || left.localeCompare(right));
      neighbors.forEach(id => {
        visited.add(id);
        queue.push(id);
      });
    }
    clusters.push(cluster);
  });

  const connected = clusters.filter(cluster => cluster.length > 1);
  const isolated = clusters
    .filter(cluster => cluster.length === 1)
    .map(cluster => cluster[0])
    .sort((left, right) => left.localeCompare(right));
  if (isolated.length) connected.push(isolated);
  return connected.sort((left, right) =>
    right.length - left.length || left[0].localeCompare(right[0])
  );
}

function positionNodesByConnections(
  nodes: RevimNode[],
  relationships: RevimRelationship[]
): void {
  const nodesById = new Map(nodes.map(node => [node.id, node]));
  const clusters = connectedNodeClusters(nodes, relationships);
  const targetColumns = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));
  let column = 0;
  let row = 0;
  let rowHeight = 0;

  clusters.forEach(cluster => {
    const clusterColumns = Math.ceil(Math.sqrt(cluster.length));
    const clusterRows = Math.ceil(cluster.length / clusterColumns);
    if (column > 0 && column + clusterColumns > targetColumns) {
      row += rowHeight + 1;
      column = 0;
      rowHeight = 0;
    }
    cluster.forEach((id, index) => {
      const node = nodesById.get(id);
      if (!node) return;
      node.position = {
        x: 60 + (column + index % clusterColumns) * 250,
        y: 60 + (row + Math.floor(index / clusterColumns)) * 150
      };
    });
    column += clusterColumns + 1;
    rowHeight = Math.max(rowHeight, clusterRows);
  });
}

export function analyzeSources(
  projectName: string,
  inputs: SourceInput[],
  configFiles: SourceInput[] = []
): GeneratedDocument {
  const sources = inputs
    .map(input => ({ ...input, path: normalizeSourcePath(input.path) }))
    .sort((left, right) => left.path.localeCompare(right.path));
  const knownPaths = new Set(sources.map(source => source.path));
  const pathAliasConfigs = parsePathAliasConfigs(configFiles);
  const nodeById = new Map<string, RevimNode>();
  const evidenceByEdge = new Map<string, string[]>();

  for (const source of sources) {
    const id = `file:${source.path}`;
    const name = source.path.split("/").at(-1) ?? source.path;
    nodeById.set(id, {
      id,
      kind: "component",
      title: name,
      summary: source.path,
      position: { x: 60, y: 60 },
      sources: [{ path: source.path, line: 1 }],
      verified: "verified",
      tags: ["auto-generated", "source-file"]
    });

    for (const reference of collectImports(source.path, source.content)) {
      const targetPath = reference.specifier.startsWith(".")
        ? resolveSourcePath(
            path.posix.normalize(`${source.path.slice(0, source.path.lastIndexOf("/") + 1)}${reference.specifier}`),
            knownPaths
          )
        : pathAliasTarget(source.path, reference.specifier, knownPaths, pathAliasConfigs);
      let targetId: string;
      if (targetPath) {
        targetId = `file:${targetPath}`;
      } else if (!reference.specifier.startsWith(".") &&
          !reference.specifier.startsWith("@/") &&
          !reference.specifier.startsWith("~/")) {
        const packageName = externalPackageName(reference.specifier);
        targetId = `external:${packageName}`;
        if (!nodeById.has(targetId)) {
          nodeById.set(targetId, {
            id: targetId,
            kind: "external",
            title: packageName,
            summary: "External package or runtime module",
            position: { x: 60, y: 60 },
            verified: "verified",
            tags: ["auto-generated", "external"]
          });
        }
      } else {
        continue;
      }
      const edgeId = `import:${id}->${targetId}`;
      const evidence = evidenceByEdge.get(edgeId) ?? [];
      evidence.push(`${source.path}:${reference.line} imports "${reference.specifier}"`);
      evidenceByEdge.set(edgeId, evidence);
    }
  }

  const nodes = [...nodeById.values()].sort((left, right) => left.id.localeCompare(right.id));
  const relationships = [...evidenceByEdge.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([id, evidence]) => {
      const separator = id.indexOf("->");
      return {
        id,
        source: id.slice("import:".length, separator),
        target: id.slice(separator + 2),
        kind: "uses" as const,
        evidence: evidence.sort()
      };
    });
  positionNodesByConnections(nodes, relationships);

  return {
    schema: "https://revim.dev/schemas/revim.schema.json",
    formatVersion: "1.0",
    project: { name: projectName },
    nodes,
    relationships,
    views: [],
    annotations: []
  };
}

export function isCompatibleDocument(value: unknown): value is Partial<GeneratedDocument> {
  if (!value || typeof value !== "object") return false;
  const document = value as Record<string, unknown>;
  if (
    document.schema !== "https://revim.dev/schemas/revim.schema.json" ||
    document.formatVersion !== "1.0" ||
    !document.project ||
    typeof document.project !== "object" ||
    typeof (document.project as Record<string, unknown>).name !== "string" ||
    !Array.isArray(document.nodes) ||
    !document.nodes.every(isRevimNode) ||
    !Array.isArray(document.relationships) ||
    !document.relationships.every(isRevimRelationship)
  ) {
    return false;
  }
  return (document.annotations === undefined || Array.isArray(document.annotations)) &&
    (document.views === undefined || Array.isArray(document.views));
}

export function mergeGeneratedDocument(
  generated: GeneratedDocument,
  previous: Partial<GeneratedDocument> | undefined
): GeneratedDocument {
  if (!previous || !Array.isArray(previous.nodes)) return generated;

  const previousNodes = previous.nodes.filter(isRevimNode);
  const generatedIds = new Set(generated.nodes.map(node => node.id));
  const retainedNodes = previousNodes
    .filter(node => !node.tags?.includes("auto-generated"))
    .filter(node => !generatedIds.has(node.id))
    .filter(node => typeof node.id === "string");
  const retainedIds = new Set(retainedNodes.map(node => node.id));
  const positions = new Map(
    previousNodes
      .filter(node => node.tags?.includes("auto-generated"))
      .map(node => [node.id, node.position])
  );
  const generatedNodes = generated.nodes.map(node => ({
    ...node,
    position: validPosition(positions.get(node.id)) ?? node.position
  }));
  const validNodeIds = new Set([...generatedIds, ...retainedIds]);
  const sourceReferenceRelationships = retainedNodes.flatMap(node =>
    (node.sources ?? []).flatMap(source => {
      if (typeof source.path !== "string" || source.path.startsWith("/") || /^[A-Za-z]:/.test(source.path)) {
        return [];
      }
      const sourcePath = path.posix.normalize(source.path.replace(/\\/g, "/"));
      if (sourcePath === ".." || sourcePath.startsWith("../")) return [];
      const targetId = `file:${sourcePath}`;
      if (!generatedIds.has(targetId) || node.id === targetId) return [];
      return [{
        id: `source-ref:${node.id}->${targetId}`,
        source: node.id,
        target: targetId,
        kind: "uses" as const,
        evidence: [
          `Declared source reference: ${sourcePath}${source.line ? `:${source.line}` : ""}`
        ]
      }];
    })
  );
  const retainedRelationships = Array.isArray(previous.relationships)
    ? previous.relationships.filter(relationship =>
        typeof relationship?.id === "string" &&
        typeof relationship.source === "string" &&
        typeof relationship.target === "string" &&
        !relationship.id.startsWith("import:") &&
        !relationship.id.startsWith("source-ref:") &&
        validNodeIds.has(relationship.source) &&
        validNodeIds.has(relationship.target)
      )
    : [];
  const annotations = Array.isArray(previous.annotations)
    ? previous.annotations.filter(annotation =>
        typeof annotation?.id === "string" &&
        typeof annotation.text === "string" &&
        (!annotation.nodeId || validNodeIds.has(annotation.nodeId))
      )
    : [];

  return {
    ...previous,
    ...generated,
    project: { ...previous.project, ...generated.project },
    nodes: [...generatedNodes, ...retainedNodes],
    relationships: [
      ...generated.relationships,
      ...sourceReferenceRelationships,
      ...retainedRelationships
    ],
    views: Array.isArray(previous.views) ? previous.views : generated.views,
    annotations
  };
}

function validPosition(value: unknown): { x: number; y: number } | undefined {
  if (!value || typeof value !== "object") return undefined;
  const position = value as { x?: unknown; y?: unknown };
  return typeof position.x === "number" && Number.isFinite(position.x) &&
    typeof position.y === "number" && Number.isFinite(position.y)
    ? { x: position.x, y: position.y }
    : undefined;
}

function isRevimNode(value: unknown): value is RevimNode {
  if (!value || typeof value !== "object") return false;
  const node = value as Partial<RevimNode>;
  return typeof node.id === "string" &&
    typeof node.title === "string" &&
    ["product", "feature", "component", "service", "data", "event", "external"].includes(node.kind ?? "") &&
    validPosition(node.position) !== undefined &&
    (node.tags === undefined || (
      Array.isArray(node.tags) &&
      node.tags.every((tag: unknown) => typeof tag === "string")
    )) &&
    (node.sources === undefined || (
      Array.isArray(node.sources) &&
      node.sources.every(isSourceReference)
    ));
}

function isSourceReference(value: unknown): value is { path: string; line?: number } {
  if (!value || typeof value !== "object") return false;
  const source = value as { path?: unknown; line?: unknown };
  return typeof source.path === "string" &&
    (source.line === undefined || (Number.isInteger(source.line) && Number(source.line) > 0));
}

function isRevimRelationship(value: unknown): value is RevimRelationship {
  if (!value || typeof value !== "object") return false;
  const relationship = value as Partial<RevimRelationship>;
  return typeof relationship.id === "string" &&
    typeof relationship.source === "string" &&
    typeof relationship.target === "string" &&
    ["uses", "contains", "depends-on", "reads", "writes", "sends", "receives"].includes(relationship.kind ?? "") &&
    (relationship.sourcePort === undefined || isPort(relationship.sourcePort)) &&
    (relationship.targetPort === undefined || isPort(relationship.targetPort));
}

function isPort(value: unknown): value is "top" | "right" | "bottom" | "left" {
  return value === "top" || value === "right" || value === "bottom" || value === "left";
}
