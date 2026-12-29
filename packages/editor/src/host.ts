// The complete contract between the editor and whatever embeds it.
import type { AgentReport, Changeset, CodeByPath, DocumentPatch, FindingRun, RevimDocument, RevimExplanation, RevimNode, RevimRelationship, SourceReference, ToolAdvice, ToolStatus } from "@revim/core";

export interface PreviewLine { number: number; text: string }

/** A past graph, reduced to what is needed to draw and compare it. */
export interface Snapshot {
  id: string;
  /** ISO timestamp. */
  time: string;
  reason: string;
  /** Source revision reported by the host, if any. */
  revision?: string;
  /** Only code inside existing parts changed, so the next such change shortly after joins it. */
  working?: boolean;
  nodes: RevimNode[];
  relationships: RevimRelationship[];
}

/** Work that an agent said it started and finished, and what changed in between. */
export interface TaskRecord { id: string; title: string; request?: string; author: string; startedAt: string; finishedAt?: string; /** Another session than the one that started it. */ finishedBy?: string; /** Set when this is not the record that Revim wrote, or that is not known. */ record?: "changed" | "added" | "unchecked"; changeset?: Changeset; overlaps?: string[]; /** What the agent said about its own work, when it ran in the question box. */ report?: AgentReport }
export interface RunSummary { id: string; flowId: string; objective: string; startedAt: string; state: "passed" | "failed" | "blocked"; steps: Array<{ nodeId: string; title: string; state: "passed" | "failed" | "blocked" | "not-run"; attempt: number; seconds: number; reason?: string; output?: string }>; patch?: string; summary?: string; /** Present when the checks were isolated. */ sandbox?: object }

/** A coding agent whose Revim server is running in this project now. */
export interface AgentPresence { name: string; connectedAt: string; lastUsedAt?: string }

/** One model, in the words of the service that offers it. `more` marks older or rarer ones; `auto` is false when it cannot work in Auto mode. */
export interface AiModel { id: string; label: string; detail?: string; more?: boolean; auto?: boolean }
/** What the connected AI offers. An empty model or effort leaves the choice to the service. */
export interface AiChoice { name: string; model: string; models: AiModel[]; effort: string; efforts: string[];
  /** These models belong to the coding agent, so they also apply to the work it is given. */
  agent?: boolean }
/** How much the coding agent does without asking. */
export type AgentMode = "manual" | "acceptEdits" | "plan" | "auto";
/** `ask` only answers and `map` may suggest map edits. The others hand the request to the coding agent. */
export type AskMode = "ask" | "map" | AgentMode;
export interface Attachment { kind: "files" | "changes" | "problems"; label: string }

/** A change that an answer suggests. Without `changes` it exists only in words, so the AI still has to draft the map edits. */
export interface Proposal { id: string; changes: string[] }

/** Something the coding agent needs from the person before it goes on. */
export interface WorkQuestion { id: string; kind: "permission" | "plan" | "choice"; title: string;
  /** The command, change or plan itself, shown literally. */
  detail?: string; note?: string; allow: string; deny: string;
  /** Offers to allow the same for the rest of the task, in these words. */
  always?: string;
  choices?: Array<{ question: string; many: boolean; options: Array<{ label: string; detail?: string }> }> }
/** `answers` follow the order of the choices. */
export interface WorkAnswer { allow: boolean; always?: boolean; answers?: string[] }
/** What happens while the coding agent works, in order. */
/** `thinking` and `writing` carry the next piece of a text that is still growing; `said` is the whole of what was being written.
 * `checked` is what Revim itself found in the code afterwards, one finding on each line. A step with an `id` is under way until `stepDone`. */
export type WorkEvent = { kind: "request" | "thinking" | "writing" | "said" | "warning" | "checked" | "end"; text: string } | { kind: "step"; text: string; id?: string } | { kind: "stepDone"; id: string; failed?: boolean } | { kind: "question"; question: WorkQuestion } | { kind: "withdrawn"; id: string } | { kind: "clear" };

export type HostMessage =
  | { type: "document"; document: RevimDocument | null; error: string | null; revision?: string;
      /** The approvals whose signature the host checked, as `sealOf` writes them. Any other approval is shown as not verified. */
      seals?: string[];
      /** The reader approved this change here, so the canvas can undo it. */
      undoable?: boolean }
  | { type: "history"; snapshots: Snapshot[] }
  | { type: "analysisStatus"; status: "pending" | "current" | "error" | "paused"; message: string }
  | { type: "sourcePreview"; nodeId: string; path?: string; line?: number; lines?: PreviewLine[]; error?: string }
  | { type: "explanation"; explanation: RevimExplanation; proposal?: Proposal;
      /** Statements in it that cannot both be true. Without them the editor looks for itself. */
      contradictions?: string[] }
  /** What became of a proposal after the reader pressed its button. */
  | { type: "proposal"; id: string; state: "ready" | "applied"; error?: string }
  | { type: "reveal"; nodeId: string }
  /** Puts the person in the question box, ready to give the coding agent work. */
  | { type: "openChat" }
  /** The map as it was at a commit, drawn with today's names and groups. */
  | { type: "baseline"; label: string; nodes: RevimNode[]; relationships: RevimRelationship[]; /** What is different inside each file. */ code?: CodeByPath; error?: undefined } | { type: "baseline"; error: string }
  /** Local records of this project. */
  | { type: "records"; tasks: TaskRecord[]; /** Records that Revim wrote and that are gone. */ missingTasks?: number; findings: FindingRun[]; runs: RunSummary[] }
  | { type: "tools"; statuses: ToolStatus[]; advice: ToolAdvice[]; presets: Array<{ id: string; title: string; summary: string }>; error?: undefined } | { type: "tools"; error: string }
  /** `waiting` is an agent that was set up but has not started; `model` answers questions asked in Revim. */
  | { type: "connections"; agents: AgentPresence[]; waiting?: string; ai?: AiChoice;
      /** Recording works here, or can be set up. Absent when the host has no voice. */
      voice?: "ready" | "setup"; canStartAgent?: boolean;
      /** The mode used last in this project. */
      mode?: AskMode }
  | { type: "voice"; state: "recording" | "writing" | "idle" | "error"; text?: string; message?: string }
  | { type: "attached"; items: Attachment[] }
  | { type: "assistant"; state: "busy" | "idle" | "error"; message: string }
  /** What the AI or the coding agent does with a request, shown above the question box. */
  | { type: "work"; event: WorkEvent };

export type EditorMessage =
  | { type: "ready" }
  /** `approvals` names what the person approved or confirmed with this edit. Only that may be signed. */
  | { type: "edit"; document: RevimDocument; /** What was changed in it. An agent may have saved a newer map meanwhile, which `document` does not know. */ patch: DocumentPatch; approvals?: string[] }
  | { type: "openSource"; source: SourceReference }
  | { type: "previewSource"; nodeId: string; source: SourceReference }
  | { type: "importExplanation" }
  | { type: "setLiveSync"; enabled: boolean }
  | { type: "saveHistory"; snapshots: Snapshot[] }
  | { type: "copyText"; text: string; label: string }
  | { type: "analyze" }
  | { type: "openAsText" }
  /** Free-form question or change request; `nodeId` is the part it is about. */
  | { type: "ask"; question: string; nodeId?: string; mode?: AskMode; attached?: Attachment[] }
  /** The reader approves the listed changes, or asks for a draft of a proposal that has none yet. */
  | { type: "applyProposal"; id: string }
  /** Forgets the earlier questions and answers about this map. */
  | { type: "newConversation" }
  | { type: "attachFiles" }
  | { type: "setModel"; model: string }
  | { type: "setEffort"; effort: string }
  | { type: "setMode"; mode: AskMode }
  | { type: "record"; on: boolean; handsFree?: boolean }
  | { type: "stopAsking" }
  | { type: "answerWork"; id: string; answer: WorkAnswer }
  | { type: "chooseAi" }
  | { type: "connectAgent" }
  /** Opens the agent in a terminal with a model the person picks. */
  | { type: "startAgent" }
  /** Asks for a baseline. Without a revision the host uses the last commit; `choose` lets the person pick one. */
  | { type: "compareWithRevision"; choose?: boolean }
  | { type: "shareSelection"; references: string[]; objective: string }
  | { type: "loadTools" }
  | { type: "openToolsMap" }
  | { type: "addHarness"; preset: string }
  | { type: "prepareRun"; flowId: string; /** Checks run in Docker, without network or other files. */ sandbox?: boolean }
  | { type: "importReport" }
  /** Asks for what Revim itself can say about the code. The answer comes as records. */
  | { type: "inspectCode" }
  | { type: "openLink"; toolId: string };

export interface EditorHost {
  post(message: EditorMessage): void;
  onMessage(listener: (message: HostMessage) => void): void;
  getState(): unknown;
  setState(state: unknown): void;
  /** Optional abilities; the editor hides controls for the ones a host lacks. */
  readonly capabilities: { edit: boolean; source: boolean; liveSync: boolean; explanations: boolean; analyze: boolean; ask: boolean;
    /** The host can read Git, local records and the tools around the project. */
    project: boolean };
  /** URL of a mascot illustration. */
  mascot(state: "welcome" | "indexing" | "working" | "idle" | "explaining" | "repair" | "success"): string;
}
