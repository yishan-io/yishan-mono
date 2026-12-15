/** The settings pages, gathered from the settings features and the Domains that own them. */

export { AccountSettingsView } from "../account/AccountSettingsView";
export { AgentChatWidthSettingsView, ClaudeOpenInSettingsView } from "@renderer/domains/agent";
export { DaemonSettingsView } from "../daemon/DaemonSettingsView";
export { EventSourcesSettingsView } from "../event-sources/EventSourcesSettingsView";
export { EditorSettingsView } from "../editor/EditorSettingsView";
export { KeybindingsSettingsView } from "../keybindings/KeybindingsSettingsView";
export { LanguageSettingsView } from "../language/LanguageSettingsView";
export { LinkSettingsView } from "@renderer/domains/browser";
export { TitleBarSettingsView } from "../title-bar/TitleBarSettingsView";
export { TaskTagsSettingsView } from "@renderer/domains/local-task";
export { TaskTemplatesSettingsView } from "@renderer/domains/local-task";
export { MarkdownSettingsView } from "@renderer/domains/files";
export { NotificationSettingsView } from "@renderer/domains/notification";
export { TerminalSettingsView } from "@renderer/domains/terminal";
export { WorkspaceSettingsView } from "@renderer/domains/workspace";

export { AgentProviderSettingsView } from "@renderer/domains/agent";
export { AgentCliSettingsView } from "../cli/AgentCliSettingsView";
export { CLISettingsView } from "../cli/CLISettingsView";
export { SkillsSettingsView } from "@renderer/domains/agent";
export { AgentsSettingsView as SubagentsSettingsView } from "@renderer/domains/agent";
export { ComputerUseSettingsView } from "@renderer/domains/agent";
export { SandboxSettingsView } from "@renderer/domains/agent";
export { NetworkLimitsSettingsView } from "@renderer/domains/agent";
export { McpSettingsView } from "@renderer/domains/agent";
export { MemorySettingsView } from "@renderer/domains/agent";
export { PointSettingsView } from "@renderer/domains/agent";
