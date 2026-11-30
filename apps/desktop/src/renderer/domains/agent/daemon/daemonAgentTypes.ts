/**
 * Agent wire DTOs (desktop7 Phase 26). Owned by the Agent Domain
 * Infrastructure; the daemon payload shapes are the transport contract.
 * The root `rpc/wire` keeps only the wire protocol itself.
 */

export type SkillSourceKind = "official" | "url" | "global" | "project" | "package" | "settings";

export type SkillInfo = {
  name: string;
  description: string;
  version: string;
  source: string;
  sourceKind: SkillSourceKind;
  installed: boolean;
  installedForAgents: string[];
  official: boolean;
  canUpdate: boolean;
  hasUpdate: boolean;
};

export type SkillDetail = SkillInfo & {
  files: Record<string, string>;
};

export type SkillListResponse = {
  skills: SkillInfo[];
};

export type PiExtensionInfo = {
  name: string;
  description: string;
  source: string;
  version: string;
  latestVersion: string;
  hasUpdate: boolean;
  official: boolean;
  installed: boolean;
};

export type PiExtensionListResponse = {
  extensions: PiExtensionInfo[];
};

export type PiExtensionMutationInput = {
  source: string;
};

export type AgentDefinitionInfo = {
  name: string;
  description: string;
  model: string;
  thinking: string;
  /** Null when the definition's frontmatter names no tools (a nil Go slice). */
  tools: string[] | null;
  official: boolean;
};

export type AgentDefinitionListResponse = {
  agents: AgentDefinitionInfo[];
};

export type AgentDefinitionDetail = AgentDefinitionInfo & {
  content: string;
};

export type AgentDefinitionCreateInput = {
  name: string;
  description: string;
  content: string;
  model: string;
  thinking: string;
  tools: string[];
};

export type AgentDefinitionUpdateInput = {
  name: string;
  content: string;
  expectedOriginalContent?: string;
};

export type AgentDefinitionNameInput = {
  name: string;
};

export type MemorySearchInput = {
  query: string;
  workspaceId?: string;
  scope?: string;
  limit?: number;
};

export type MemorySearchResult = {
  path: string;
  snippet: string;
  score: number;
};

export type MemoryReconcileResult = {
  inserted: number;
  updated: number;
  deleted: number;
};

export type MemoryUpdateConfigInput = {
  enabled: boolean;
  model: string;
};

/** Memory summarizer settings. The summarizer always runs on Pi; model is optional. */
export type MemoryConfig = {
  enabled: boolean;
  model: string;
};

export type PiListSessionsInput = {
  cwd: string;
};

export type PiGetSessionFileInput = {
  sessionId: string;
  cwd: string;
};

export type PiGetSessionFileResult = {
  /** Full transcript path; empty when no transcript exists yet. */
  filePath: string;
};

export type PiListActiveSessionsInput = Record<string, never>;

export type PiSessionSummary = {
  sessionId: string;
  timestamp: string;
  model?: string;
  previewText?: string;
  sessionName?: string;
  cwd?: string;
};

/** One live agent-chat session. Session identity is shared by daemon runtime and Pi resume. */
export type PiActiveSessionSummary = {
  sessionId: string;
  tabId: string;
  workspaceId: string;
  cwd: string;
  /** The session's display name (set by pi.rename or a task run); absent until named. */
  title?: string;
};
