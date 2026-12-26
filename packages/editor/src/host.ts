// The complete contract between the editor and whatever embeds it.
import type { RevimDocument, RevimExplanation, RevimNode, RevimRelationship, SourceReference } from "@revim/core";

export interface PreviewLine { number: number; text: string }

/** A past graph, reduced to what is needed to draw and compare it. */
export interface Snapshot {
  id: string;
  /** ISO timestamp. */
  time: string;
  reason: string;
  /** Source revision reported by the host, if any. */
  revision?: string;
  nodes: RevimNode[];
  relationships: RevimRelationship[];
}

export type HostMessage =
  | { type: "document"; document: RevimDocument | null; error: string | null; revision?: string;
      /** The reader approved this change here, so the canvas can undo it. */
      undoable?: boolean }
  | { type: "history"; snapshots: Snapshot[] }
  | { type: "analysisStatus"; status: "pending" | "current" | "error" | "paused"; message: string }
  | { type: "sourcePreview"; nodeId: string; path?: string; line?: number; lines?: PreviewLine[]; error?: string }
  | { type: "explanation"; explanation: RevimExplanation }
  | { type: "reveal"; nodeId: string }
  | { type: "assistant"; state: "busy" | "idle" | "error"; message: string };

export type EditorMessage =
  | { type: "ready" }
  | { type: "edit"; document: RevimDocument }
  | { type: "openSource"; source: SourceReference }
  | { type: "previewSource"; nodeId: string; source: SourceReference }
  | { type: "importExplanation" }
  | { type: "setLiveSync"; enabled: boolean }
  | { type: "saveHistory"; snapshots: Snapshot[] }
  | { type: "copyText"; text: string; label: string }
  | { type: "analyze" }
  | { type: "openAsText" }
  /** Free-form question or change request; `nodeId` is the part it is about. */
  | { type: "ask"; question: string; nodeId?: string }
  | { type: "stopAsking" }
  | { type: "chooseAi" }
  | { type: "connectAgent" };

export interface EditorHost {
  post(message: EditorMessage): void;
  onMessage(listener: (message: HostMessage) => void): void;
  getState(): unknown;
  setState(state: unknown): void;
  /** Optional abilities; the editor hides controls for the ones a host lacks. */
  readonly capabilities: { edit: boolean; source: boolean; liveSync: boolean; explanations: boolean; analyze: boolean; ask: boolean };
  /** URL of a mascot illustration. */
  mascot(state: "welcome" | "indexing" | "working" | "idle" | "explaining" | "repair" | "success"): string;
}
