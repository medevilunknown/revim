/** Original Revim icon geometry: 24px grid, 1.7px round strokes, no fills. */
export type IconTone = "violet" | "blue" | "green" | "teal" | "cyan" | "amber" | "orange" | "pink" | "neutral";
export type IconCategory = "architecture" | "source" | "interface" | "service" | "data" | "logic" | "security" | "verification" | "tools" | "control";

export interface IconDefinition {
  /** Human-readable name; also the accessible label in catalogs and menus. */
  label: string;
  category: IconCategory;
  tone: IconTone;
  /** SVG path data only. Markup is never accepted, so adapters cannot inject elements. */
  path: string;
}

const icons = new Map<string, IconDefinition>();
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9\s.,+-]+$/;

/** Adapters add icons under a namespaced id, for example `notebook:cell`. */
export function registerIcon(id: string, definition: IconDefinition): void {
  if (!PATH_DATA.test(definition.path)) throw new Error(`Icon ${id} must contain SVG path data only`);
  if (icons.has(id)) throw new Error(`Icon ${id} is already registered`);
  icons.set(id, definition);
}
export const getIcon = (id: string): IconDefinition | undefined => icons.get(id);
export const listIcons = (): Array<[string, IconDefinition]> => [...icons.entries()];

const define = (category: IconCategory, entries: Record<string, [string, IconTone, string]>) => {
  for (const [id, [label, tone, path]] of Object.entries(entries)) registerIcon(id, { label, category, tone, path });
};

define("architecture", {
  project: ["Project", "violet", "M12 2.8L20 7.2V16.8L12 21.2L4 16.8V7.2ZM4.2 7.4L12 11.8L19.8 7.4M12 11.8V21M8 5L16 9.6"],
  system: ["System", "blue", "M12 3.2L20.8 8L12 12.8L3.2 8ZM3.2 12L12 16.8L20.8 12M3.2 16L12 20.8L20.8 16"],
  feature: ["Feature", "green", "M4.4 3.5H9.6Q10.5 3.5 10.5 4.4V9.6Q10.5 10.5 9.6 10.5H4.4Q3.5 10.5 3.5 9.6V4.4Q3.5 3.5 4.4 3.5ZM14.4 3.5H19.6Q20.5 3.5 20.5 4.4V9.6Q20.5 10.5 19.6 10.5H14.4Q13.5 10.5 13.5 9.6V4.4Q13.5 3.5 14.4 3.5ZM4.4 13.5H9.6Q10.5 13.5 10.5 14.4V19.6Q10.5 20.5 9.6 20.5H4.4Q3.5 20.5 3.5 19.6V14.4Q3.5 13.5 4.4 13.5ZM14.4 13.5H19.6Q20.5 13.5 20.5 14.4V19.6Q20.5 20.5 19.6 20.5H14.4Q13.5 20.5 13.5 19.6V14.4Q13.5 13.5 14.4 13.5Z"],
  module: ["Module", "violet", "M12 3L19.5 7.3V16.7L12 21L4.5 16.7V7.3ZM4.8 7.5L12 11.7L19.2 7.5M12 11.7V20.7"],
  dependency: ["Dependency", "violet", "M8.2 10.7L15.6 6.6M8.2 13.3L15.6 17.4M8.6 12A2.8 2.8 0 1 1 3 12A2.8 2.8 0 1 1 8.6 12ZM21 5.3A2.8 2.8 0 1 1 15.4 5.3A2.8 2.8 0 1 1 21 5.3ZM21 18.7A2.8 2.8 0 1 1 15.4 18.7A2.8 2.8 0 1 1 21 18.7Z"],
  external: ["External package", "neutral", "M13.5 4H20V10.5M20 4L11.5 12.5M10 5.5H5.5Q4 5.5 4 7V18.5Q4 20 5.5 20H17Q18.5 20 18.5 18.5V14"]
});
define("source", {
  component: ["Component", "teal", "M8 6.5L2.8 12L8 17.5M16 6.5L21.2 12L16 17.5M13.8 4.5L10.2 19.5"],
  file: ["File", "neutral", "M13.5 3H6.5Q5 3 5 4.5V19.5Q5 21 6.5 21H17.5Q19 21 19 19.5V8.5ZM13.5 3V8.5H19M8.5 13H15.5M8.5 16.8H13"],
  config: ["Configuration", "neutral", "M9.5 4H8.5Q6.5 4 6.5 6V9.5Q6.5 12 4 12Q6.5 12 6.5 14.5V18Q6.5 20 8.5 20H9.5M14.5 4H15.5Q17.5 4 17.5 6V9.5Q17.5 12 20 12Q17.5 12 17.5 14.5V18Q17.5 20 15.5 20H14.5"],
  command: ["Command", "neutral", "M4.5 4H19.5Q21 4 21 5.5V18.5Q21 20 19.5 20H4.5Q3 20 3 18.5V5.5Q3 4 4.5 4ZM7 9L10 12L7 15M12.5 15.5H16.5"]
});
define("interface", {
  screen: ["Screen", "cyan", "M4.5 4H19.5Q21 4 21 5.5V18.5Q21 20 19.5 20H4.5Q3 20 3 18.5V5.5Q3 4 4.5 4ZM3 8.7H21M6.2 6.4H6.3M9 6.4H9.1"]
});
define("service", {
  service: ["Service", "cyan", "M7 19H17.2A4.3 4.3 0 0 0 18 10.5A6.2 6.2 0 0 0 6.2 9.2A5 5 0 0 0 7 19ZM9 14.3H9.1M12 14.3H12.1M15 14.3H15.1"],
  api: ["API", "violet", "M7 19H17.2A4.3 4.3 0 0 0 18 10.5A6.2 6.2 0 0 0 6.2 9.2A5 5 0 0 0 7 19ZM10.3 11.8L8.2 14L10.3 16.2M13.7 11.8L15.8 14L13.7 16.2"],
  event: ["Event", "amber", "M13.5 2.8L4.8 13.6H11L9.8 21.2L19.2 10H12.6Z"]
});
define("data", {
  data: ["Database", "amber", "M4 6.2C4 4.4 7.6 3 12 3S20 4.4 20 6.2S16.4 9.4 12 9.4S4 8 4 6.2ZM4 6.2V17.8C4 19.6 7.6 21 12 21S20 19.6 20 17.8V6.2M4 12C4 13.8 7.6 15.2 12 15.2S20 13.8 20 12"],
  table: ["Table", "teal", "M4.5 4H19.5Q21 4 21 5.5V18.5Q21 20 19.5 20H4.5Q3 20 3 18.5V5.5Q3 4 4.5 4ZM3 9H21M3 14.5H21M9 9V20M15 9V20"]
});
define("logic", {
  logic: ["Function", "amber", "M9.8 4.6Q6.8 3.4 6.2 7L4.4 17Q3.9 20.4 1.8 19.6M3.6 10.4H8.6M13 7.5Q9.8 12.4 13 17.4M19.6 7.5Q22.8 12.4 19.6 17.4M16.3 12.4H16.4"]
});
define("security", {
  auth: ["Identity and access", "orange", "M12 3L19.5 5.8V11.4C19.5 16 16.6 19.4 12 21C7.4 19.4 4.5 16 4.5 11.4V5.8ZM13.8 10.4A1.8 1.8 0 1 1 10.2 10.4A1.8 1.8 0 1 1 13.8 10.4ZM12 12.3V15.6"]
});
define("verification", {
  test: ["Test", "pink", "M8.8 3H15.2M10 3V9.4L4.6 18.4Q3.4 21 6.2 21H17.8Q20.6 21 19.4 18.4L14 9.4V3M7.2 15H16.8"]
});
define("tools", {
  agent: ["Coding agent", "violet", "M6.5 8H17.5Q19.5 8 19.5 10V17Q19.5 19 17.5 19H6.5Q4.5 19 4.5 17V10Q4.5 8 6.5 8ZM12 8V4.5M10.5 4.5H13.5M9 12.5V14M15 12.5V14M2.5 12V15M21.5 12V15"],
  model: ["Model", "blue", "M7.5 7H16.5V17H7.5ZM10 7V3.5M14 7V3.5M10 20.5V17M14 20.5V17M7.5 10H4M7.5 14H4M20 10H16.5M20 14H16.5"],
  instructions: ["Instructions", "teal", "M6 3.5H16.5Q18 3.5 18 5V20.5H7.5Q6 20.5 6 19V3.5ZM6 19Q6 17.5 7.5 17.5H18M9.5 7.5H14.5M9.5 11H14.5"],
  plug: ["Tool connection", "cyan", "M9 3.5V8M15 3.5V8M6.5 8H17.5V11.5A5.5 5.5 0 0 1 6.5 11.5ZM12 17V20.5"],
  scanner: ["Security scan", "orange", "M12 3L19.5 5.8V11.4C19.5 16 16.6 19.4 12 21C7.4 19.4 4.5 16 4.5 11.4V5.8ZM8.5 12L11 14.5L15.5 9.5"],
  quality: ["Quality check", "green", "M4 6.5L5.6 8L8.4 5M4 13L5.6 14.5L8.4 11.5M4 19.5L5.6 21L8.4 18M12 6.5H20M12 13H20M12 19.5H20"],
  design: ["Interface parts", "pink", "M4.5 4.5H11V11H4.5ZM19.5 7.8A3.3 3.3 0 1 1 13 7.8A3.3 3.3 0 1 1 19.5 7.8ZM7.8 13.5L11.5 20H4ZM13.5 14H19.5V20H13.5Z"],
  hook: ["Hook", "amber", "M13 5.5A2 2 0 1 1 9 5.5A2 2 0 1 1 13 5.5ZM11 7.5V15.5A4 4 0 0 0 19 15.5V13M16.5 15L19 12.5L21.5 15"],
  workflow: ["Automation", "blue", "M4 4H9.5V9.5H4ZM14.5 14.5H20V20H14.5ZM9.5 6.8H15Q17.2 6.8 17.2 9V14.5M14.8 12L17.2 14.5L19.6 12"],
  harness: ["Harness", "violet", "M7 5.5A2 2 0 1 1 3 5.5A2 2 0 1 1 7 5.5ZM14 12A2 2 0 1 1 10 12A2 2 0 1 1 14 12ZM21 18.5A2 2 0 1 1 17 18.5A2 2 0 1 1 21 18.5ZM6.5 7L10.4 10.7M13.6 13.3L17.5 17M7.5 5.5H17Q19 5.5 19 7.5V9.5M5 16V14.5M5 18.5H12"],
  approval: ["Your approval", "amber", "M15.5 7.5A3.5 3.5 0 1 1 8.5 7.5A3.5 3.5 0 1 1 15.5 7.5ZM4.5 20.5V19A5 5 0 0 1 9.5 14H12M14.5 18L16.8 20.3L21 15.5"]
});
define("control", {
  problem: ["Problem", "orange", "M12 4L21 19.5H3ZM12 10V14.2M12 16.8V16.9"],
  library: ["Parts library", "neutral", "M4 4.5H8.5V19.5H4ZM8.5 4.5H13V19.5H8.5ZM14.6 6.2L18.4 5.2L21 18.2L17.2 19.2ZM4 8H8.5M8.5 16H13"],
  split: ["Side by side", "neutral", "M4.5 4H19.5Q21 4 21 5.5V18.5Q21 20 19.5 20H4.5Q3 20 3 18.5V5.5Q3 4 4.5 4ZM12 4V20"],
  filter: ["Changes only", "neutral", "M4 5.5H20L14 12.5V18.5L10 20.5V12.5Z"],
  microphone: ["Record", "neutral", "M9 6.5A3 3 0 0 1 15 6.5V11.5A3 3 0 0 1 9 11.5ZM6 11.5A6 6 0 0 0 18 11.5M12 17.5V20.5M9 20.5H15"],
  voice: ["Talk with it", "neutral", "M4 10V14M8 7V17M12 4V20M16 7V17M20 10V14"],
  send: ["Point an agent here", "neutral", "M5 3.5L19 11L12.6 12.8L9.8 19Z"],
  add: ["Add", "neutral", "M12 5V19M5 12H19"],
  group: ["Group", "neutral", "M5.5 8H14.5Q16 8 16 9.5V18.5Q16 20 14.5 20H5.5Q4 20 4 18.5V9.5Q4 8 5.5 8ZM8 8V5.5Q8 4 9.5 4H18.5Q20 4 20 5.5V14.5Q20 16 18.5 16H16"],
  collapse: ["Collapse", "neutral", "M9 4H5.5Q4 4 4 5.5V9M15 4H18.5Q20 4 20 5.5V9M9 20H5.5Q4 20 4 18.5V15M15 20H18.5Q20 20 20 18.5V15M8.5 12H15.5"],
  expand: ["Expand", "neutral", "M9 4H5.5Q4 4 4 5.5V9M15 4H18.5Q20 4 20 5.5V9M9 20H5.5Q4 20 4 18.5V15M15 20H18.5Q20 20 20 18.5V15M12 8.5V15.5M8.5 12H15.5"],
  undo: ["Undo", "neutral", "M8.5 5L4 9.5L8.5 14M4 9.5H14.5A5 5 0 0 1 14.5 19.5H11"],
  redo: ["Redo", "neutral", "M15.5 5L20 9.5L15.5 14M20 9.5H9.5A5 5 0 0 0 9.5 19.5H13"],
  search: ["Search", "neutral", "M16.5 10.2A6.3 6.3 0 1 1 3.9 10.2A6.3 6.3 0 1 1 16.5 10.2ZM14.9 14.9L20.2 20.2"],
  run: ["Trace", "neutral", "M7 4.4V19.6L19.4 12Z"],
  arrange: ["Arrange", "neutral", "M14.4 6A2.4 2.4 0 1 1 9.6 6A2.4 2.4 0 1 1 14.4 6ZM8.4 18A2.4 2.4 0 1 1 3.6 18A2.4 2.4 0 1 1 8.4 18ZM20.4 18A2.4 2.4 0 1 1 15.6 18A2.4 2.4 0 1 1 20.4 18ZM10.8 8.2L7.2 15.8M13.2 8.2L16.8 15.8M8.4 18H15.6"],
  properties: ["Properties", "neutral", "M3.5 6.5H11M15.4 6.5H20.5M3.5 12H6M10.4 12H20.5M3.5 17.5H13M17.4 17.5H20.5M15.4 6.5A2.2 2.2 0 1 1 11 6.5A2.2 2.2 0 1 1 15.4 6.5ZM10.4 12A2.2 2.2 0 1 1 6 12A2.2 2.2 0 1 1 10.4 12ZM17.4 17.5A2.2 2.2 0 1 1 13 17.5A2.2 2.2 0 1 1 17.4 17.5Z"],
  history: ["History", "neutral", "M4 4.5V9H8.5M4.3 9A8.3 8.3 0 1 1 3.8 13M12 8V12.4L15 14.2"],
  compare: ["Compare", "neutral", "M8 18.2A2.3 2.3 0 1 1 3.4 18.2A2.3 2.3 0 1 1 8 18.2ZM20.6 5.8A2.3 2.3 0 1 1 16 5.8A2.3 2.3 0 1 1 20.6 5.8ZM5.7 15.9V8.5Q5.7 5.8 8.4 5.8H12M9.8 3.4L12.2 5.8L9.8 8.2M18.3 8.1V15.5Q18.3 18.2 15.6 18.2H12"],
  explain: ["Explain", "neutral", "M9.2 17V15.6C7.4 14.5 6 12.6 6 10A6 6 0 0 1 18 10C18 12.6 16.6 14.5 14.8 15.6V17ZM9.8 20.5H14.2M12 17V12.4M10 10.8L12 12.4L14 10.8"],
  focus: ["Focus", "neutral", "M15.2 12A3.2 3.2 0 1 1 8.8 12A3.2 3.2 0 1 1 15.2 12ZM12 3.5V6M12 18V20.5M3.5 12H6M18 12H20.5"],
  fit: ["Fit to view", "neutral", "M4 9V5.5Q4 4 5.5 4H9M15 4H18.5Q20 4 20 5.5V9M20 15V18.5Q20 20 18.5 20H15M9 20H5.5Q4 20 4 18.5V15M8.5 9.5H15.5V14.5H8.5Z"],
  inspector: ["Inspector", "neutral", "M4.5 4H19.5Q21 4 21 5.5V18.5Q21 20 19.5 20H4.5Q3 20 3 18.5V5.5Q3 4 4.5 4ZM14.5 4V20M17 8H18.5M17 11.5H18.5"],
  distraction: ["Distraction-free", "neutral", "M4 4L9 9M9 5V9H5M20 4L15 9M15 5V9H19M4 20L9 15M9 19V15H5M20 20L15 15M15 19V15H19"],
  bookmark: ["Saved view", "neutral", "M7.5 3.5H16.5Q18 3.5 18 5V20.5L12 16L6 20.5V5Q6 3.5 7.5 3.5Z"],
  edit: ["Edit appearance", "neutral", "M4 20L5 15.4L16 4.4Q17.4 3.2 18.8 4.6L19.4 5.2Q20.8 6.6 19.6 8L8.6 19ZM14 6.4L17.6 10"],
  more: ["More", "neutral", "M5.5 12H5.6M12 12H12.1M18.4 12H18.5"],
  vision: ["Vision", "neutral", "M6 21V4M6 5C8.6 3.4 11.4 6.2 14.6 5L19.5 3.8V13L14.6 14.2C11.4 15.4 8.6 12.6 6 14.2M3.8 21H8.2"],
  close: ["Close", "neutral", "M6 6L18 18M18 6L6 18"],
  chevron: ["Open", "neutral", "M9 5L16 12L9 19"],
  pause: ["Pause", "neutral", "M8.5 5V19M15.5 5V19"],
  evidence: ["Evidence", "neutral", "M10 14L14 10M8.6 10.6L5.4 13.8A3.7 3.7 0 0 0 10.6 19L13.4 16.2M15.4 13.4L18.6 10.2A3.7 3.7 0 0 0 13.4 5L10.6 7.8"],
  check: ["Verified", "neutral", "M5 12.6L10 17.4L19.4 7"],
  cell: ["Notebook cell", "cyan", "M5.5 4H18.5Q20 4 20 5.5V18.5Q20 20 18.5 20H5.5Q4 20 4 18.5V5.5Q4 4 5.5 4ZM8 9L11 12L8 15M13 15H16.5"],
  unknown: ["Unknown", "neutral", "M9 9.2A3 3 0 1 1 13.4 11.8Q12 12.6 12 14.2M12 17.6V17.7"],
  copy: ["Copy", "neutral", "M9.5 8H18.5Q20 8 20 9.5V18.5Q20 20 18.5 20H9.5Q8 20 8 18.5V9.5Q8 8 9.5 8ZM16 8V5.5Q16 4 14.5 4H5.5Q4 4 4 5.5V14.5Q4 16 5.5 16H8"]
});

/** Maps semantic kinds to icons. Unknown domain kinds fall back to a readable default. */
const kindIcons: Record<string, string> = {
  product: "project", application: "module", system: "system", feature: "feature", subfeature: "feature",
  component: "component", logic: "logic", source: "file", service: "service", data: "data", event: "event", external: "external",
  "software:test": "test", "software:screen": "screen", "software:api": "api", "software:config": "config",
  "software:command": "command", "software:auth": "auth", "software:module": "module", "software:table": "table", "notebook:cell": "cell", "program:function": "logic",
  "tool:agent": "agent", "tool:model-runtime": "model", "tool:instructions": "instructions", "tool:mcp-server": "plug", "tool:scanner": "scanner", "tool:quality": "quality", "tool:library": "dependency",
  "tool:service": "service", "tool:design-system": "design", "tool:cli": "command", "tool:script": "command", "tool:hook": "hook", "tool:workflow": "workflow", "harness:flow": "harness", "harness:step": "run"
};
export function iconForKind(kind: string, override?: string): string {
  if (override && icons.has(override)) return override;
  return kindIcons[kind] ?? (icons.has(kind) ? kind : "component");
}
/** Lets a domain adapter reuse or introduce an icon for one of its node kinds. */
export function registerKindIcon(kind: string, iconId: string): void {
  if (!icons.has(iconId)) throw new Error(`Unknown icon ${iconId}`);
  kindIcons[kind] = iconId;
}
