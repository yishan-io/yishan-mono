/**
 * Agent feature public API.
 *
 * Exports the stable command surface, agent chat models, and public state
 * surfaces. Internal Stores and Runtime implementations are not exported.
 *
 * Ordering constraint: the leaf `model/agentSettings`
 * re-export must stay FIRST. The Agent enablement store
 * (`state/agentSettingsStore`) imports this module and calls
 * `createDefaultAgentInUseByKind` at evaluation time, and Agent features
 * import the settings index back (eval cycle). A mid-cycle importer can read
 * the binding only after this statement executes; moving it later re-triggers
 * `createDefaultAgentInUseByKind is not a function`.
 */
export {
  AGENT_KINDS_WITH_DEDICATED_SETTINGS_SECTION,
  SUPPORTED_DESKTOP_AGENT_KINDS,
  isDesktopAgentKind,
  type DesktopAgentKind,
} from "./providers";
export { AGENT_SETTINGS_LABEL_KEY_BY_KIND } from "./ui/agentIconPresentation";

export type { AgentModelInfo } from "./commands/agentCommands";
export { listAgentModels } from "./commands/agentCommands";
export {
  clearTerminalAgentStatus,
  parseObserverSessionKey,
  recordAgentObserverStatus,
  resetAgentLifecycleState,
} from "./commands/agentSessionLifecycle";
export { formatAgentSessionTitle } from "./skills/agentSkillText";

export { agentChatStore } from "./state/agentChatStore";
export { chatStore, type WorkspaceAgentStatus, type WorkspaceUnreadTone } from "./state/chatStore";
// Stable UI entry points for cross-feature composition.
export { AgentChatView } from "./features/agent-chat/chat/AgentChatView";
export { RecentAgentSessions } from "./features/agent-chat/chat/RecentAgentSessions";
export { WorkspaceAgentChatSurface } from "./features/agent-chat/chat/WorkspaceAgentChatSurface";
export { AgentIcon } from "./ui/AgentIcon";

export { SessionHistoryMenu } from "./features/agent-chat/session/SessionHistoryMenu";

export {
  ModelPickerMenu,
  buildModelPickerOption,
  groupModelPickerOptionsByProvider,
  stripProviderPrefix,
} from "./features/select-model";
export { ProviderMark } from "./ui/ProviderMark";

export { findTabWithSession, stopPiSession } from "./commands/agentChatCommands";
export { releasePiSession } from "./runtime/agentSessionRuntime";
export { fetchAgentSessionFilePath, listActivePiSessions } from "./commands/agentChatSessionHistory";

export { AgentChatRecoveryCoordinator } from "./runtime/agentChatRecovery";
// Agent configuration + definition commands (desktop7 Phase 23 — moved from Settings).
export { getVoiceTranscriptionUsage } from "./api/voiceTranscriptionApi";
export type { VoiceTranscriptionUsageRecord } from "./api/types";
export {
  checkAgentGlobalConfigExternalDirectoryPermission,
  ensureAgentGlobalConfigExternalDirectoryPermission,
} from "./commands/agentConfigCommands";

// Agent administration UI composed by the Settings shell.
export { AgentProviderSettingsView } from "./features/manage-providers/AgentProviderSettingsView";
export { CustomizeSettingsView } from "./features/agent-definitions/CustomizeSettingsView";
export { MemorySettingsView } from "./features/agent-memory/MemorySettingsView";
