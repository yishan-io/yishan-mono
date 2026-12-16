/** The settings pages, gathered from the settings features and the Domains that own them. */

export {
  AgentChatSettingsView,
  AgentLimitsSettingsView,
  AgentProviderSettingsView,
  AgentsSettingsView as SubagentsSettingsView,
  ComputerUseSettingsView,
  McpSettingsView,
  MemorySettingsView,
  SkillsSettingsView,
} from "@renderer/domains/agent";

export { LinkSettingsView } from "@renderer/domains/browser";
export { MarkdownSettingsView } from "@renderer/domains/files";
export { TaskTagsSettingsView } from "@renderer/domains/local-task";
export { NotificationSettingsView } from "@renderer/domains/notification";
export { WorkspaceSettingsView } from "@renderer/domains/workspace";
export { AccountSettingsView } from "../account/AccountSettingsView";
export { DaemonSettingsView } from "../daemon/DaemonSettingsView";
export { EditorSettingsView } from "../editor/EditorSettingsView";
export { EventSourcesSettingsView } from "../event-sources/EventSourcesSettingsView";
export { KeybindingsSettingsView } from "../keybindings/KeybindingsSettingsView";
export { LanguageSettingsView } from "../language/LanguageSettingsView";
export { TitleBarSettingsView } from "../title-bar/TitleBarSettingsView";
export { ToolsSettingsView } from "../tools/ToolsSettingsView";
