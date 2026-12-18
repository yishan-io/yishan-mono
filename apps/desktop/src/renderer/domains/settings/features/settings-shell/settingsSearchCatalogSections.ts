import { NOTIFICATION_SETTINGS } from "@renderer/domains/notification";
import {
  LuBell,
  LuBot,
  LuCpu,
  LuExternalLink,
  LuGitBranch,
  LuGlobe,
  LuKeyboard,
  LuPalette,
  LuPanelTop,
  LuPencil,
  LuTags,
  LuUser,
  LuWebhook,
  LuWrench,
} from "react-icons/lu";
import type { SettingsSearchCatalogItem } from "./settingsSearchCatalog";

/** Search entries of each settings page, by the page that owns them. */

export const DAEMON_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "daemon-runtime",
    tab: "daemon",
    icon: LuCpu,
    labelKey: "settings.daemon.title",
    sectionLabelKey: "settings.items.daemon",
    keywordKeys: [
      "settings.daemon.description",
      "settings.daemon.rows.status",
      "settings.daemon.rows.version",
      "settings.daemon.rows.id",
      "settings.daemon.rows.websocket",
      "settings.daemon.actions.refresh",
    ],
  },
  {
    id: "daemon-controls",
    tab: "daemon",
    icon: LuCpu,
    labelKey: "settings.daemon.controls.title",
    sectionLabelKey: "settings.items.daemon",
    keywordKeys: [
      "settings.daemon.controls.description",
      "settings.daemon.restart.label",
      "settings.daemon.restart.description",
      "settings.daemon.restart.action",
      "settings.daemon.quitOnExit.label",
      "settings.daemon.quitOnExit.description",
    ],
  },
  {
    id: "daemon-relay",
    tab: "daemon",
    icon: LuCpu,
    labelKey: "settings.daemon.relay.title",
    sectionLabelKey: "settings.items.daemon",
    keywordKeys: [
      "settings.daemon.relay.description",
      "settings.daemon.relay.rows.remoteAccess",
      "settings.daemon.relay.rows.status",
    ],
  },
];

export const TOOLS_SEARCH_ITEMS: SettingsSearchCatalogItem[] = (["git", "github", "claude", "yishan"] as const).map(
  (toolId) => ({
    id: `tools-${toolId}`,
    tab: "tools",
    icon: LuWrench,
    labelKey: `onboarding.toolSetup.tools.${toolId}.name`,
    sectionLabelKey: "settings.items.tools",
    keywordKeys: [`onboarding.toolSetup.tools.${toolId}.description`, "settings.tools.description"],
  }),
);

export const ACCOUNT_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "account-profile",
    tab: "account",
    icon: LuUser,
    labelKey: "settings.account.title",
    sectionLabelKey: "settings.items.account",
    keywordKeys: [
      "settings.account.description",
      "settings.account.fields.name",
      "settings.account.fields.email",
      "settings.account.fields.userId",
    ],
  },
];
export const GENERAL_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "appearance-theme",
    tab: "general",
    icon: LuPalette,
    labelKey: "settings.appearance.theme.title",
    sectionLabelKey: "settings.items.general",
    keywordKeys: [
      "settings.appearance.theme.description",
      "settings.appearance.theme.options.light",
      "settings.appearance.theme.options.dark",
      "settings.appearance.theme.options.system",
      "settings.items.appearance",
    ],
  },
  {
    id: "language-selection",
    tab: "general",
    icon: LuGlobe,
    labelKey: "settings.language.title",
    sectionLabelKey: "settings.items.general",
    keywordKeys: [
      "settings.language.description",
      "settings.language.selectLabel",
      "settings.language.options.en",
      "settings.language.options.zh",
    ],
  },
  {
    id: "appearance-agent-chat-width",
    tab: "general",
    icon: LuBot,
    labelKey: "settings.appearance.agentChat.title",
    sectionLabelKey: "settings.items.general",
    keywordKeys: [
      "settings.appearance.agentChat.description",
      "settings.appearance.agentChat.width.label",
      "settings.appearance.agentChat.width.description",
      "settings.appearance.agentChat.width.options.fixed",
      "settings.appearance.agentChat.width.options.full",
    ],
  },
  {
    id: "appearance-prompt-suggestions",
    tab: "general",
    icon: LuBot,
    labelKey: "settings.appearance.agentChat.promptSuggestions.label",
    sectionLabelKey: "settings.items.general",
    keywordKeys: ["settings.appearance.agentChat.title", "settings.appearance.agentChat.promptSuggestions.description"],
  },
  {
    id: "appearance-claude-open-in",
    tab: "general",
    icon: LuBot,
    labelKey: "settings.agents.claudeOpenIn.label",
    sectionLabelKey: "settings.items.general",
    keywordKeys: [
      "settings.appearance.agentChat.title",
      "settings.agents.claudeOpenIn.description",
      "settings.agents.claudeOpenIn.options.chat",
      "settings.agents.claudeOpenIn.options.terminal",
    ],
  },
  {
    id: "appearance-title-bar",
    tab: "general",
    icon: LuPanelTop,
    labelKey: "settings.appearance.titleBar.title",
    sectionLabelKey: "settings.items.general",
    keywordKeys: [
      "settings.appearance.titleBar.description",
      "settings.appearance.titleBar.usageMonitor.label",
      "settings.appearance.titleBar.usageMonitor.description",
      "settings.appearance.titleBar.ports.label",
      "settings.appearance.titleBar.ports.description",
    ],
  },
  {
    id: "link-target",
    tab: "general",
    icon: LuExternalLink,
    labelKey: "settings.links.title",
    sectionLabelKey: "settings.items.general",
    keywordKeys: [
      "settings.links.description",
      "settings.links.targetLabel",
      "settings.links.options.built-in",
      "settings.links.options.external",
    ],
  },
];
export const EDITOR_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "editor-code",
    tab: "editor",
    icon: LuPencil,
    labelKey: "settings.appearance.editor.title",
    sectionLabelKey: "settings.items.editor",
    keywordKeys: [
      "settings.appearance.editor.description",
      "settings.appearance.editor.theme.label",
      "settings.appearance.editor.theme.description",
      "settings.appearance.editor.fontSize.label",
      "settings.appearance.editor.fontSize.description",
      "settings.appearance.editor.wordWrap.label",
      "settings.appearance.editor.wordWrap.description",
    ],
  },
  {
    id: "editor-markdown",
    tab: "editor",
    icon: LuPencil,
    labelKey: "settings.appearance.markdown.title",
    sectionLabelKey: "settings.items.editor",
    keywordKeys: [
      "settings.appearance.markdown.description",
      "settings.appearance.markdown.theme.label",
      "settings.appearance.markdown.theme.options.inherit",
      "settings.appearance.markdown.theme.options.light",
      "settings.appearance.markdown.theme.options.dark",
      "settings.appearance.markdown.previewFontSize.label",
      "settings.appearance.markdown.previewFontSize.options.small",
      "settings.appearance.markdown.previewFontSize.options.medium",
      "settings.appearance.markdown.previewFontSize.options.large",
      "settings.appearance.markdown.previewWidth.label",
      "settings.appearance.markdown.previewWidth.options.readable",
      "settings.appearance.markdown.previewWidth.options.full",
      "settings.appearance.markdown.outlineVisible.label",
      "settings.appearance.markdown.outlineVisible.description",
    ],
  },
];
export const KEYBINDINGS_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "keybindings-list",
    tab: "keybindings",
    icon: LuKeyboard,
    labelKey: "keybindings.title",
    sectionLabelKey: "settings.items.keybindings",
    keywordKeys: ["keybindings.subtitle", "keybindings.scope.global", "keybindings.scope.workspace"],
  },
];
export const GIT_WORKSPACE_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "workspace-default-context",
    tab: "workspace",
    icon: LuGitBranch,
    labelKey: "settings.workspace.defaultContext.label",
    sectionLabelKey: "settings.items.workspace",
    keywordKeys: ["settings.workspace.defaultContext.description"],
  },
  {
    id: "workspace-auto-fix",
    tab: "workspace",
    icon: LuGitBranch,
    labelKey: "settings.workspace.autoFix.label",
    sectionLabelKey: "settings.items.workspace",
    keywordKeys: ["settings.workspace.autoFix.description"],
  },
  {
    id: "git-workspace-branch-prefix",
    tab: "workspace",
    icon: LuGitBranch,
    labelKey: "settings.git.workspace.title",
    sectionLabelKey: "settings.items.workspace",
    keywordKeys: [
      "settings.git.workspace.description",
      "settings.git.workspace.prefixModeLabel",
      "settings.git.workspace.prefix.none",
      "settings.git.workspace.prefix.user",
      "settings.git.workspace.prefix.custom",
      "settings.git.workspace.customPrefixLabel",
      "settings.git.workspace.previewLabel",
    ],
  },
];

export const NOTIFICATION_SEARCH_ITEMS: SettingsSearchCatalogItem[] = NOTIFICATION_SETTINGS.map((item) => ({
  id: `notification-item-${item.id}`,
  tab: "notifications",
  icon: LuBell,
  labelKey: item.labelKey,
  sectionLabelKey: "settings.items.notifications",
  keywordKeys: item.keywordKeys,
  focusItemId: item.id,
}));

export const LOCAL_TAGS_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "local-tags-colors",
    tab: "localTags",
    icon: LuTags,
    labelKey: "settings.localTasks.tagManagement.title",
    sectionLabelKey: "settings.items.localTags",
    keywordKeys: [
      "settings.localTasks.tagManagement.description",
      "settings.localTasks.keywords.tags",
      "settings.localTasks.keywords.colors",
      "settings.localTasks.keywords.aliases",
    ],
  },
];

export const EVENT_SOURCES_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "event-sources-github",
    tab: "eventSources",
    icon: LuWebhook,
    labelKey: "settings.eventSources.github.title",
    sectionLabelKey: "settings.items.eventSources",
    keywordKeys: ["settings.eventSources.github.description", "settings.eventSources.github.senders.label"],
  },
  {
    id: "event-sources-webhooks",
    tab: "eventSources",
    icon: LuWebhook,
    labelKey: "settings.eventSources.webhooks.title",
    sectionLabelKey: "settings.items.eventSources",
    keywordKeys: [
      "settings.eventSources.webhooks.description",
      "settings.eventSources.details.secret",
      "settings.eventSources.details.example",
    ],
  },
];
