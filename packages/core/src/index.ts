export type RevimKind =
  | "product"
  | "feature"
  | "component"
  | "service"
  | "data"
  | "event"
  | "external";

export interface SourceReference {
  path: string;
  line?: number;
  symbol?: string;
}

export interface RevimPosition {
  x: number;
  y: number;
}

export interface RevimNode {
  id: string;
  kind: RevimKind;
  title: string;
  summary?: string;
  position: RevimPosition;
  size?: { width: number; height: number };
  sources?: SourceReference[];
  verified?: "verified" | "proposed" | "unknown";
  tags?: string[];
}

export interface RevimRelationship {
  id: string;
  source: string;
  target: string;
  kind: "uses" | "contains" | "depends-on" | "reads" | "writes" | "sends" | "receives";
  sourcePort?: "top" | "right" | "bottom" | "left";
  targetPort?: "top" | "right" | "bottom" | "left";
  label?: string;
  evidence?: string[];
}

export interface RevimView {
  id: string;
  name: string;
  zoom?: number;
  center?: RevimPosition;
  visibleNodeIds?: string[];
}

export interface RevimDocument {
  schema: "https://revim.dev/schemas/revim.schema.json";
  formatVersion: "1.0";
  project: {
    name: string;
    description?: string;
  };
  nodes: RevimNode[];
  relationships: RevimRelationship[];
  views?: RevimView[];
  annotations?: Array<{
    id: string;
    nodeId?: string;
    text: string;
  }>;
}
