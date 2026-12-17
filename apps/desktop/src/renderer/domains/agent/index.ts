/** Agent domain public API. */

export { formatAgentSessionTitle } from "@yishan-io/core/agentChat";
export { attachToAgentChat } from "./attachToAgentChat";
export { agentChatTabKind, agentSubagentTabKind } from "./features/agent-chat/agentTabKinds";
export { openRecentAgentChat } from "./features/agent-chat/chat/openRecentAgentChat";
export { RecentAgentSessions } from "./features/agent-chat/chat/RecentAgentSessions";
export { ScheduledRunChat } from "./features/agent-chat/chat/ScheduledRunChat";
export { SessionHistoryMenu } from "./features/agent-chat/session/SessionHistoryMenu";
export { AgentChatSettingsView } from "./features/agent-chat-settings/AgentChatSettingsView";
export { MemorySettingsView } from "./features/agent-memory/MemorySettingsView";
export { AgentsSettingsView } from "./features/customize/AgentsSettingsView";
export { ComputerUseSettingsView } from "./features/customize/ComputerUseSettingsView";
export { McpSettingsView } from "./features/customize/McpSettingsView";
export { SkillsSettingsView } from "./features/customize/SkillsSettingsView";
export { diffQuestions } from "./features/diff-questions/diffQuestions";
export { AgentProviderSettingsView } from "./features/providers/AgentProviderSettingsView";
export { AgentLimitsSettingsView } from "./features/sandbox/AgentLimitsSettingsView";
export { StartChatComposer } from "./features/start-chat/StartChatComposer";
export { handOffToAgent } from "./handOffToAgent";
export { openClaudeChatInTerminal, openClaudeCode } from "./openClaudeCode";
export { claudePreference } from "./queries/claudePreference";
export { restoreAgentChatSessionsFromDaemon } from "./runtime/agentChatRestore";
export { fetchAgentSessionFilePath, renameAgentSession } from "./runtime/agentSessions";
export { agentChatStore } from "./state/agentChatStore";
export { type AgentSession, agentSessionStore } from "./state/agentSessionStore";
export {
  clearAgentStatus,
  recordAgentStatus,
  resetAgentStatuses,
} from "./state/agentStatus";

export { startAgentChatAdoption } from "./subscriptions/agentChatAdoption";
export { startAgentTaskRunSessions } from "./subscriptions/agentTaskRunSessions";
export { startAgentTerminalSessionSync } from "./subscriptions/agentTerminalSessionSync";
export { startAgentWorkspaceSync } from "./subscriptions/agentWorkspaceSync";
export { startSandboxSync } from "./subscriptions/sandboxSync";
export { startSideQuestionSync } from "./subscriptions/sideQuestionSync";
