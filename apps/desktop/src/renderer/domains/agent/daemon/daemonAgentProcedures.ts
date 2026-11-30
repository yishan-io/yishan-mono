import { call, request } from "@renderer/rpc";
import type {
  AddedResult,
  CreatedResult,
  InstalledResult,
  MemoryConfigResult,
  OKResult,
  PiAttachParams,
  PiRemoveProviderParams,
  PiRenameParams,
  PiSaveProviderParams,
  PiSendParams,
  PiStartParams,
  PiStartResult,
  PiStopParams,
  PiToolsListResult,
  RemovedResult,
  RestoredResult,
  SkillNameParams,
  SkillSourceParams,
  SystemAgentListModelsParams,
  UpdatedResult,
} from "@shared/contracts/generated/daemon";
import type {
  AgentDefinitionCreateInput,
  AgentDefinitionDetail,
  AgentDefinitionListResponse,
  AgentDefinitionNameInput,
  AgentDefinitionUpdateInput,
  AgentModelsResult,
  MemoryUpdateConfigInput,
  PiActiveSessionSummary,
  PiExtensionListResponse,
  PiExtensionMutationInput,
  PiGetSessionFileInput,
  PiGetSessionFileResult,
  PiListActiveSessionsInput,
  PiListSessionsInput,
  PiProviderListResult,
  PiSessionSummary,
  SkillDetail,
  SkillListResponse,
} from "./daemonAgentTypes";

/**
 * Agent procedure adapters (desktop7 Phase 25/26). The agent Domain owns its
 * pi / agent / skill / customize / memory namespace
 * procedures over the root transport's path-based invoke. Wire DTOs live in
 * `daemonAgentTypes` (Domain Infrastructure, desktop7 Phase 26); these
 * wrappers are the only agent code that touches transport.
 */

// ─── pi ──────────────────────────────────────────────────────────────────────

export async function startPiSession(input: PiStartParams): Promise<PiStartResult> {
  return call("pi.start", input);
}

export async function attachPiSession(input: PiAttachParams): Promise<OKResult> {
  return call("pi.attach", input);
}

export async function stopPiSession(input: PiStopParams): Promise<OKResult> {
  return call("pi.stop", input);
}

export async function sendPiCommand(input: PiSendParams): Promise<OKResult> {
  return call("pi.send", input);
}

export async function renamePiSession(input: PiRenameParams): Promise<OKResult> {
  return call("pi.rename", input);
}

export async function listPiSessions(input: PiListSessionsInput): Promise<PiSessionSummary[]> {
  return call("pi.listSessions", input);
}

export async function getPiSessionFile(input: PiGetSessionFileInput): Promise<PiGetSessionFileResult> {
  return call("pi.getSessionFile", input);
}

export async function listActivePiSessions(_input?: PiListActiveSessionsInput): Promise<PiActiveSessionSummary[]> {
  return call("pi.listActiveSessions");
}

export async function listPiProviders(_input?: unknown): Promise<PiProviderListResult> {
  return call("pi.listProviders");
}

export async function savePiProvider(input: PiSaveProviderParams): Promise<OKResult> {
  return call("pi.saveProvider", input);
}

export async function removePiProvider(input: PiRemoveProviderParams): Promise<OKResult> {
  return call("pi.removeProvider", input);
}

// ─── agent ───────────────────────────────────────────────────────────────────

/** Lists one agent's models; agentKind is required by the daemon. */
export async function listAgentModels(input: SystemAgentListModelsParams): Promise<AgentModelsResult> {
  return call("agent.listModels", input);
}

// ─── agent global config (external directory permission) ────────────────────

export async function checkAgentGlobalConfigExternalDirectoryPermission(input?: {
  agentKind?: string;
}): Promise<unknown> {
  return request("app.checkAgentGlobalConfigExternalDirectoryPermission", input ?? {});
}

export async function ensureAgentGlobalConfigExternalDirectoryPermission(input?: {
  agentKind?: string;
}): Promise<unknown> {
  return request("app.ensureAgentGlobalConfigExternalDirectoryPermission", input ?? {});
}

// ─── memory ──────────────────────────────────────────────────────────────────

export async function getMemoryConfig(): Promise<MemoryConfigResult> {
  return call("memory.getConfig");
}

export async function updateMemoryConfig(config: MemoryUpdateConfigInput): Promise<OKResult> {
  return call("memory.updateConfig", config);
}

// ─── skill ───────────────────────────────────────────────────────────────────

export async function listAgentSkills(): Promise<SkillListResponse> {
  return call("skill.list");
}

export async function getAgentSkillDetail(input: SkillNameParams): Promise<SkillDetail> {
  return call("skill.detail", input);
}

export async function addAgentSkill(input: SkillSourceParams): Promise<AddedResult> {
  return call("skill.add", input);
}

export async function removeAgentSkill(input: SkillNameParams): Promise<RemovedResult> {
  return call("skill.remove", input);
}

export async function updateAgentSkill(input: SkillNameParams): Promise<UpdatedResult> {
  return call("skill.update", input);
}

export async function updateAllAgentSkills(): Promise<UpdatedResult> {
  return call("skill.updateAll");
}

export async function listAvailableAgentTools(): Promise<PiToolsListResult> {
  return call("customize.tools.list");
}

// ─── customize: extensions ───────────────────────────────────────────────────

export async function listPiExtensions(): Promise<PiExtensionListResponse> {
  return call("customize.extensions.list");
}

export async function installPiExtension(input: PiExtensionMutationInput): Promise<InstalledResult> {
  return call("customize.extensions.install", input);
}

export async function removePiExtension(input: PiExtensionMutationInput): Promise<RemovedResult> {
  return call("customize.extensions.remove", input);
}

export async function updatePiExtension(input: PiExtensionMutationInput): Promise<UpdatedResult> {
  return call("customize.extensions.update", input);
}

// ─── customize: agent definitions ────────────────────────────────────────────

export async function listAgentDefinitions(): Promise<AgentDefinitionListResponse> {
  return call("customize.agents.list");
}

export async function getAgentDefinitionDetail(input: AgentDefinitionNameInput): Promise<AgentDefinitionDetail> {
  return call("customize.agents.detail", input);
}

export async function createAgentDefinition(input: AgentDefinitionCreateInput): Promise<CreatedResult> {
  return call("customize.agents.create", input);
}

export async function updateAgentDefinition(input: AgentDefinitionUpdateInput): Promise<UpdatedResult> {
  return call("customize.agents.update", input);
}

export async function removeAgentDefinition(input: AgentDefinitionNameInput): Promise<RemovedResult> {
  return call("customize.agents.remove", input);
}

export async function restoreAgentDefinition(input: AgentDefinitionNameInput): Promise<RestoredResult> {
  return call("customize.agents.restore", input);
}
