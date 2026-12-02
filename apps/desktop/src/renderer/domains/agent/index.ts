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

export {
  clearAgentStatusForSession,
  parseObserverSessionKey,
  recordAgentObserverStatus,
  resetAgentLifecycleState,
} from "./commands/agentSessionLifecycle";

export { formatAgentSessionTitle } from "./skills/agentSkillText";

export { agentChatStore } from "./state/agentChatStore";
export { chatStore, type WorkspaceAgentStatus, type WorkspaceUnreadTone } from "./state/chatStore";
// Stable UI entry points for cross-feature composition.
export { RecentAgentSessions } from "./features/agent-chat/chat/RecentAgentSessions";
export { AgentIcon } from "./ui/AgentIcon";

export { SessionHistoryMenu } from "./features/agent-chat/session/SessionHistoryMenu";

export {
  ModelPickerMenu,
  buildModelPickerOption,
  groupModelPickerOptionsByProvider,
  stripProviderPrefix,
} from "./features/select-model";

export { ProviderMark } from "./ui/ProviderMark";

export { agentChatTabKind, agentSubagentTabKind } from "./agentTabKinds";
export { agentSessionStore, type AgentSession } from "./state/agentSessionStore";
export { fetchAgentSessionFilePath, renameAgentSession } from "./agentSessionFlows";
export { startAgentTaskRunSessions } from "./subscriptions/agentTaskRunSessions";
export { startAgentTerminalSessionSync } from "./subscriptions/agentTerminalSessionSync";
export { startAgentWorkspaceSync } from "./subscriptions/agentWorkspaceSync";

export { restoreAgentChatSessionsFromDaemon } from "./runtime/agentChatRestore";
export { getVoiceTranscriptionUsage } from "./api/voiceTranscriptionApi";
export type { VoiceTranscriptionUsageRecord } from "./api/types";

// Agent administration UI composed by the Settings shell.
export { AgentProviderSettingsView } from "./features/manage-providers/AgentProviderSettingsView";
export { CustomizeSettingsView } from "./features/agent-definitions/CustomizeSettingsView";
export { MemorySettingsView } from "./features/agent-memory/MemorySettingsView";
export { type CustomizeFocusItemId, isCustomizeFocusItemId } from "./features/agent-definitions/customizeFocus";
export { TaskRunSection, type TaskRunSectionProps } from "./features/task-run/TaskRunSection";
