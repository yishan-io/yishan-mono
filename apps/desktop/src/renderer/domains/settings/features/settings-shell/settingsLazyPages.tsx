import { lazy } from "react";

/**
 * Settings pages. Those of other Domains load lazily, as their modules and the settings ones
 * import each other.
 */

export { AccountSettingsView } from "../account/AccountSettingsView";
export const AgentChatWidthSettingsView = lazy(() =>
  import("@renderer/domains/agent").then((m) => ({ default: m.AgentChatWidthSettingsView })),
);
export const DaemonSettingsView = lazy(() =>
  import("../daemon/DaemonSettingsView").then((m) => ({ default: m.DaemonSettingsView })),
);
export { EditorSettingsView } from "../editor/EditorSettingsView";
export { KeybindingsSettingsView } from "../keybindings/KeybindingsSettingsView";
export { LanguageSettingsView } from "../language/LanguageSettingsView";
export const LinkSettingsView = lazy(() =>
  import("@renderer/domains/browser").then((m) => ({ default: m.LinkSettingsView })),
);
export const TitleBarSettingsView = lazy(() =>
  import("../title-bar/TitleBarSettingsView").then((m) => ({ default: m.TitleBarSettingsView })),
);
export const TaskTagsSettingsView = lazy(() =>
  import("@renderer/domains/local-task").then((m) => ({ default: m.TaskTagsSettingsView })),
);
export const TaskTemplatesSettingsView = lazy(() =>
  import("@renderer/domains/local-task").then((m) => ({ default: m.TaskTemplatesSettingsView })),
);
export const MarkdownSettingsView = lazy(() =>
  import("@renderer/domains/files").then((m) => ({ default: m.MarkdownSettingsView })),
);
export const NotificationSettingsView = lazy(() =>
  import("@renderer/domains/notification").then((m) => ({ default: m.NotificationSettingsView })),
);
export const TerminalSettingsView = lazy(() =>
  import("@renderer/domains/terminal").then((m) => ({ default: m.TerminalSettingsView })),
);
export const WorkspaceSettingsView = lazy(() =>
  import("@renderer/domains/workspace").then((m) => ({ default: m.WorkspaceSettingsView })),
);

export const AgentProviderSettingsView = lazy(() =>
  import("@renderer/domains/agent").then((m) => ({ default: m.AgentProviderSettingsView })),
);
export { AgentCliSettingsView } from "../cli/AgentCliSettingsView";
export { CLISettingsView } from "../cli/CLISettingsView";
export const SkillsSettingsView = lazy(() =>
  import("@renderer/domains/agent").then((m) => ({ default: m.SkillsSettingsView })),
);
export const SubagentsSettingsView = lazy(() =>
  import("@renderer/domains/agent").then((m) => ({ default: m.AgentsSettingsView })),
);
export const ComputerUseSettingsView = lazy(() =>
  import("@renderer/domains/agent").then((m) => ({ default: m.ComputerUseSettingsView })),
);
export const McpSettingsView = lazy(() =>
  import("@renderer/domains/agent").then((m) => ({ default: m.McpSettingsView })),
);
export const MemorySettingsView = lazy(() =>
  import("@renderer/domains/agent").then((m) => ({ default: m.MemorySettingsView })),
);
