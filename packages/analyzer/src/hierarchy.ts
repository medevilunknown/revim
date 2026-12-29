import * as path from "node:path";
import { GraphIndex, divergence, layeredLayout, type RevimDocument, type RevimEvidence, type RevimKind, type RevimRelationship } from "@revim/core";
import { purposeSentence, type RevimNode, type SourceInput } from "./facts.js";
import type { WorkspacePackage } from "./typescript.js";

/** Card size assumed before a host has measured the rendered node. */
export const CARD = { width: 264, height: 196 };

function positionScope(nodes: RevimNode[], relationships: RevimRelationship[]): void {
  const positions = layeredLayout(nodes.map(node => ({ id: node.id, ...CARD })), relationships);
  for (const node of nodes) node.position = positions.get(node.id) ?? node.position;
}

/** File roles come from naming conventions, so they are always recorded as inferred. */
export function fileRole(sourcePath: string): { kind: RevimKind; role: string } {
  const rules: Array<[RegExp, RevimKind, string]> = [
    [/(?:^|\/)(?:tests?|__tests__|e2e|spec|integration_test)\/|\.(?:test|spec)\.[^/]+$|_(?:test|spec)\.[^./]+$|\.t$|(?:^|\/)test_[^/]+\.(?:py|rb|c|cc|cpp)$|\w(?:Tests?|Spec)\.(?:swift|java|kt|cs|fs|vb|php|scala|groovy|hs|cc|cpp)$|(?:^|\/)[\w.]+\.(?:\w+)?Tests?\//i, "software:test", "test"],
    [/(?:^|\/)[^/]+\.config\.[^/]+$|(?:^|\/)config\//i, "software:config", "configuration"],
    [/(?:^|\/)(?:(?:Dockerfile|Containerfile|Makefile|GNUmakefile|Jenkinsfile|CMakeLists\.txt|BUILD|WORKSPACE|meson\.build|pom\.xml|justfile|Rakefile|Gemfile)(?:\.\w+)?|(?:docker-)?compose[\w.-]*\.ya?ml)$|\.(?:tf|tofu|hcl|bicep|nix|mk|cmake|bzl|gradle|[cfv]\w*proj)$|(?:^|\/)\.(?:github|gitlab)/i, "software:config", "build and deployment settings"],
    [/(?:^|\/)(?:auth|authentication|authorization|session)(?:[./-])/i, "software:auth", "identity and access code"],
    [/(?:^|\/)(?:api|routes?|controllers?)\/|(?:^|\/)route\.[^/]+$/i, "software:api", "API surface"],
    [/(?:^|\/)(?:db|database|models?|repositories|storage|store|migrations?)(?:\/|\.[^/]+$)|\.sql$/i, "data", "data access code"],
    [/(?:^|\/)(?:pages?|screens?|views?)\/|(?:page|screen|view)\.(?:tsx|jsx|dart|swift)$/i, "software:screen", "screen"],
    [/(?:^|\/)(?:services?|server|workers?)(?:\/|\.[^/]+$)|\.service\.[^/]+$/i, "service", "service"],
    [/(?:^|\/)(?:events?|queue|subscribers?|listeners?)(?:\/|\.[^/]+$)/i, "event", "event handling code"],
    [/(?:^|\/)(?:cli|bin|commands?|scripts?)(?:\/|\.[^/]+$)/i, "software:command", "command"],
    [/(?:^|\/)index\.[^/]+$/i, "software:module", "module entry"]
  ];
  const match = rules.find(([pattern]) => pattern.test(sourcePath));
  return match ? { kind: match[1], role: match[2] } : { kind: "component", role: "component" };
}

const titleCase = (name: string) => { const words = name.replace(/[-_]/g, " "); return words.charAt(0).toUpperCase() + words.slice(1); };

/** File names that say nothing without their folder. */
const GENERIC = /^(?:index|main|mod|lib|page|layout|route|loading|error|handler|actions?|types?|utils?|helpers?|constants?|code|config|models?|schema|styles|app|server|client|__init__|__main__|_layout|\[.*\]|\+\w+)(?:[._](?:test|spec|d))?\.\w+$|^(?:build|settings)\.gradle(?:\.kts)?$|^(?:Dockerfile|Containerfile|Makefile|Jenkinsfile|CMakeLists\.txt|BUILD(?:\.bazel)?|meson\.build|pom\.xml|SKILL\.md|(?:variables|outputs|providers|versions|backend)\.tf|default\.nix)$/i;
/** The address for a page or endpoint, otherwise the file name, with its folder where the name alone is not enough. Depends on the path only, so it never changes because of another file. */
export function displayName(file: string, address?: string): string {
  if (address) return address;
  const segments = file.split("/"), name = segments.pop()!;
  if (!GENERIC.test(name)) return name;
  // A folder that is itself a placeholder or a convention needs the one above it too.
  const folders: string[] = [];
  while (segments.length) { const folder = segments.pop()!; if (/^(?:src|lib|\(.*\))$/.test(folder)) continue; folders.unshift(folder); if (!/^\[.*\]$/.test(folder)) break; }
  return [...folders, name].join("/");
}

/** These are navigation hypotheses, never claims that a business feature is verified. */
function featureGroup(sourcePath: string): { id: string; title: string; basis: string } {
  const segments = sourcePath.split("/");
  for (const marker of ["features", "domains", "modules", "apps", "packages"]) {
    const index = segments.indexOf(marker);
    if (index >= 0 && index + 2 < segments.length) {
      const scope = segments.slice(0, index + 2).join("/");
      return { id: `group:${scope}`, title: titleCase(segments[index + 1]), basis: `directory ${scope}` };
    }
  }
  const rules: Array<[RegExp, string, string]> = [
    [/(?:^|\/)(?:test|tests|__tests__)(?:\/)|\.(?:test|spec)\./, "verification", "Verification"],
    [/(?:analy[sz]|parser|indexer)/i, "analysis", "Source analysis"],
    [/(?:^|\/)(?:(?:Dockerfile|Containerfile|Makefile|GNUmakefile|Jenkinsfile|CMakeLists\.txt|BUILD|WORKSPACE|meson\.build|pom\.xml|justfile|Rakefile|Gemfile)(?:\.\w+)?|(?:docker-)?compose[\w.-]*\.ya?ml)$|\.(?:tf|tofu|hcl|bicep|nix|mk|cmake|bzl|gradle|[cfv]\w*proj)$|(?:^|\/)\.(?:github|gitlab)/i, "software:config", "Build and deployment settings"],
    [/(?:^|\/)(?:auth|authentication)(?:\/|\.)/i, "identity", "Identity and access"],
    [/(?:^|\/)(?:api|routes|controllers|server)(?:\/|\.)/i, "api", "Application API"],
    [/(?:^|\/)(?:db|database|models|storage)(?:\/|\.)/i, "data", "Data and storage"],
    [/(?:^|\/)(?:components|views|pages|ui|editor)(?:\/|\.)|\.(?:tsx|jsx)$/i, "interface", "User interface"],
    [/(?:^|\/)(?:cli|commands)(?:\/|\.)/i, "commands", "Command interface"]
  ];
  const rule = rules.find(([pattern]) => pattern.test(sourcePath));
  if (rule) return { id: `group:${rule[1]}`, title: rule[2], basis: "source path naming convention" };
  const depth = segments[0] === "src" || segments[0] === "lib" || segments[0] === "app" ? 1 : 0;
  if (segments.length > depth + 1) {
    const scope = segments.slice(0, depth + 1).join("/");
    return { id: `group:${scope}`, title: titleCase(segments[depth]), basis: `directory ${scope}` };
  }
  return { id: "group:application", title: "Application foundation", basis: "unclassified source files" };
}

/** First plain paragraph of a README; headings, badges, lists, code and HTML do not describe a purpose. */
export function readmeIntro(content: string): { text: string; line: number } | undefined {
  let fenced = false;
  const lines = content.split(/\r?\n/);
  for (let index = 0; index < Math.min(lines.length, 60); index += 1) {
    if (/^\s*(?:```|~~~)/.test(lines[index])) { fenced = !fenced; continue; }
    if (fenced || !/^[\p{L}*_`\d"']/u.test(lines[index]) || /^\d+[.)]\s|^\*\s/.test(lines[index])) continue;
    let end = index;
    while (end + 1 < lines.length && lines[end + 1].trim() && !/^[#>`<|-]/.test(lines[end + 1])) end += 1;
    if (/^[=-]{3,}\s*$/.test(lines[index + 1] ?? "")) continue;
    const text = purposeSentence(lines.slice(index, end + 1).join(" ").replace(/!?\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1").replace(/[*_`]/g, ""));
    return text ? { text, line: index + 1 } : undefined;
  }
  return undefined;
}

/** Group connections stand for many imports; the imports themselves keep the full evidence. */
const MAX_GROUP_EVIDENCE = 12;
const DETECTED_EDGE = /^(?:import|code-use|request|data-access|table-reference|table-definition):/;
/** Summarises detected links at every level where the two files sit in different groups. */
export function aggregateDependencies(nodes: RevimNode[], relationships: RevimRelationship[]): RevimRelationship[] {
  const index = new GraphIndex({ nodes, relationships } as unknown as RevimDocument);
  const guessed = (id: string) => index.nodes.get(id)?.tags?.includes("inferred") ?? false;
  const aggregate = new Map<string, RevimRelationship>();
  const importsOnly = new Map<string, boolean>();
  const imports = new Map<string, number>();
  for (const edge of relationships) {
    if (!DETECTED_EDGE.test(edge.id)) continue;
    const pair = divergence(index, edge.source, edge.target);
    if (!pair || (pair.source === edge.source && pair.target === edge.target)) continue;
    const id = `group-dependency:${pair.source}->${pair.target}`;
    const current = aggregate.get(id) ?? {
      id, source: pair.source, target: pair.target, kind: "depends-on" as const,
      // The imports are facts. The summary is only as certain as the grouping it crosses.
      label: "imports from", certainty: guessed(pair.source) || guessed(pair.target) ? "inferred" as const : "confirmed" as const, evidenceRefs: []
    };
    current.evidenceRefs!.push(...(edge.evidenceRefs ?? []));
    aggregate.set(id, current);
    imports.set(id, (imports.get(id) ?? 0) + 1);
    importsOnly.set(id, (importsOnly.get(id) ?? true) && edge.id.startsWith("import:"));
    // A summary is never more certain than what it summarises.
    if (edge.certainty !== "confirmed") current.certainty = "inferred";
  }
  return [...aggregate.values()].map(summary => {
    const plain = importsOnly.get(summary.id);
    const edge = plain ? summary : { ...summary, label: "relies on" };
    const refs = [...new Set(edge.evidenceRefs)].sort();
    return refs.length > MAX_GROUP_EVIDENCE ? { ...edge, label: `${imports.get(edge.id)} ${plain ? "imports" : "links"}; ${MAX_GROUP_EVIDENCE} shown as evidence`, evidenceRefs: refs.slice(0, MAX_GROUP_EVIDENCE) } : { ...edge, evidenceRefs: refs };
  }).sort((a, b) => a.id.localeCompare(b.id));
}

const CONTENTS: Record<string, string> = { "software:screen": "screens", "software:api": "API routes", "software:test": "tests", "software:auth": "sign-in code", "software:config": "configuration", "software:command": "commands", data: "data access", service: "services", event: "event handling" };
/** What a group mostly holds and where, without counts, so that adding a file does not rewrite it. */
function contentsOf(group: RevimNode, nodes: RevimNode[], groups: RevimNode[]): string | undefined {
  const inside = new Set([group.id, ...groups.filter(item => item.parentId === group.id).map(item => item.id)]), files = nodes.filter(node => inside.has(node.parentId ?? "") && node.sources?.length);
  if (!files.length) return undefined;
  const counts = new Map<string, number>();
  for (const file of files) if (CONTENTS[file.kind]) counts.set(CONTENTS[file.kind], (counts.get(CONTENTS[file.kind]) ?? 0) + 1);
  const main = [...counts].filter(([, count]) => count * 5 >= files.length).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 2).map(([name]) => name);
  const folders = files.map(file => path.posix.dirname(file.sources![0].path)), shared = folders.reduce((common, folder) => { while (common && folder !== common && !folder.startsWith(`${common}/`)) common = common.includes("/") ? common.slice(0, common.lastIndexOf("/")) : ""; return common; });
  const what = main.length ? main.join(" and ") : "code", where = shared && shared !== "." ? ` in ${shared}` : "";
  return `${what.charAt(0).toUpperCase()}${what.slice(1)}${where}.`;
}

const SPLIT_GROUP_ABOVE = 12;

function inferredGroup(id: string, kind: "feature" | "subfeature", title: string, basis: string): RevimNode {
  return {
    id, kind, title,
    summary: id === "group:external" ? "Packages and runtime modules this project imports." : id === "group:tables" ? "Tables created by the SQL files in this project." : `Files grouped by ${basis}.`,
    position: { x: 60, y: 60 }, verified: "unknown",
    claims: [{ plane: "detected", certainty: "inferred", text: `Navigation group inferred from ${basis}; not a verified business feature.`, evidenceRefs: [] }],
    tags: ["auto-generated", "feature-group", "inferred"]
  };
}

export function addFeatureHierarchy(
  nodes: RevimNode[], relationships: RevimRelationship[], packages: WorkspacePackage[], readmes: SourceInput[], evidence: Map<string, RevimEvidence>
): void {
  const groups = new Map<string, RevimNode>();
  for (const node of nodes) {
    const group = node.tags.includes("table") ? { id: "group:tables", title: "Database tables", basis: "CREATE TABLE statements in SQL files" }
      : node.kind === "external"
      ? { id: "group:external", title: "External dependencies", basis: "static import declarations; availability is not verified" }
      : featureGroup(node.sources![0].path);
    node.parentId = group.id;
    if (!groups.has(group.id)) groups.set(group.id, inferredGroup(group.id, "feature", group.title, group.basis));
  }
  // A package manifest states a purpose in the author's own words; quote it instead of guessing.
  for (const item of packages) {
    const group = groups.get(`group:${item.directory}`);
    if (!group || !item.description) continue;
    const ref = `doc:${item.path}:${item.line}`;
    evidence.set(ref, { id: ref, kind: "source", summary: `${item.path} describes ${item.name}`, source: { path: item.path, line: item.line } });
    group.summary = `${item.description.replace(/\.?$/, ".")}`;
    group.claims!.push({ plane: "documented", certainty: "confirmed", text: item.description, evidenceRefs: [ref] });
  }
// Without a manifest description, the folder's README usually opens with one.
  for (const file of readmes) {
    const group = groups.get(`group:${path.posix.dirname(file.path)}`);
    const intro = group && !group.claims!.some(claim => claim.plane === "documented") && readmeIntro(file.content);
    if (!intro) continue;
    const ref = `doc:${file.path}:${intro.line}`;
    evidence.set(ref, { id: ref, kind: "source", summary: `${file.path} describes this folder`, source: { path: file.path, line: intro.line } });
    group.summary = intro.text;
    group.claims!.push({ plane: "documented", certainty: "confirmed", text: intro.text, evidenceRefs: [ref] });
  }
  // Large directory groups gain one nested level so that no canvas lists every file.
  for (const group of [...groups.values()]) {
    const scope = group.id.slice("group:".length);
    const children = nodes.filter(node => node.parentId === group.id && node.sources?.[0].path.startsWith(`${scope}/`));
    if (children.length <= SPLIT_GROUP_ABOVE) continue;
    const buckets = new Map<string, RevimNode[]>();
    for (const child of children) {
      const rest = child.sources![0].path.slice(scope.length + 1).split("/");
      if (/^(?:src|lib)$/.test(rest[0]) && rest.length > 2) rest.splice(0, 2, `${rest[0]}/${rest[1]}`);
      if (rest.length > 1) buckets.set(rest[0], [...(buckets.get(rest[0]) ?? []), child]);
    }
    for (const [name, members] of [...buckets].sort(([a], [b]) => a.localeCompare(b))) {
      if (members.length < 2 || members.length === children.length) continue;
      const id = `group:${scope}/${name}`;
      if (groups.has(id)) continue;
      const nested = inferredGroup(id, "subfeature", /^(?:src|lib)$/.test(name) ? `${group.title} source` : titleCase(name.replace(/^(?:src|lib)\//, "")), `directory ${scope}/${name}`);
      nested.parentId = group.id;
      groups.set(id, nested);
      members.forEach(member => { member.parentId = id; });
    }
  }
  // Nobody described these, so say what is inside instead.
  for (const group of groups.values()) if (/^Files grouped by /.test(group.summary ?? "")) group.summary = contentsOf(group, nodes, [...groups.values()]) ?? group.summary;
  const groupNodes = [...groups.values()].sort((a, b) => a.id.localeCompare(b.id));
  nodes.push(...groupNodes);
  relationships.push(...aggregateDependencies(nodes, relationships));
  // Only connections between two parts of the same group decide where they stand in it.
  const scopes = new Map<string | undefined, { nodes: RevimNode[]; edges: RevimRelationship[] }>(), scopeOf = new Map<string, string | undefined>();
  for (const node of nodes) {
    scopeOf.set(node.id, node.parentId);
    const scope = scopes.get(node.parentId);
    if (scope) scope.nodes.push(node); else scopes.set(node.parentId, { nodes: [node], edges: [] });
  }
  for (const edge of relationships) if (scopeOf.has(edge.source) && scopeOf.has(edge.target) && scopeOf.get(edge.source) === scopeOf.get(edge.target)) scopes.get(scopeOf.get(edge.source))!.edges.push(edge);
  for (const scope of scopes.values()) positionScope(scope.nodes, scope.edges);
}

