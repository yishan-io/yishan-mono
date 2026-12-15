import type { NotificationSettingId } from "@renderer/domains/notification";
import type { IconType } from "react-icons";
import {
  LuBell,
  LuBot,
  LuBrain,
  LuCpu,
  LuFolderPen,
  LuGitBranch,
  LuHammer,
  LuKeyboard,
  LuMonitor,
  LuNetwork,
  LuPalette,
  LuPencil,
  LuPlug,
  LuTags,
  LuUser,
  LuUsers,
  LuWebhook,
  LuWrench,
} from "react-icons/lu";
import {
  COMPUTER_USE_SEARCH_ITEMS,
  MCP_SEARCH_ITEMS,
  MEMORY_SEARCH_ITEMS,
  NETWORK_LIMITS_SEARCH_ITEMS,
  PROVIDERS_SEARCH_ITEMS,
  SANDBOX_SEARCH_ITEMS,
  SKILLS_SEARCH_ITEMS,
  SUBAGENTS_SEARCH_ITEMS,
} from "./settingsSearchAgentSections";
import {
  ACCOUNT_SEARCH_ITEMS,
  APPEARANCE_SEARCH_ITEMS,
  DAEMON_SEARCH_ITEMS,
  EDITOR_SEARCH_ITEMS,
  EVENT_SOURCES_SEARCH_ITEMS,
  GIT_WORKSPACE_SEARCH_ITEMS,
  KEYBINDINGS_SEARCH_ITEMS,
  LOCAL_TAGS_SEARCH_ITEMS,
  NOTIFICATION_SEARCH_ITEMS,
  TOOLS_SEARCH_ITEMS,
} from "./settingsSearchCatalogSections";

/** The settings pages, in sidebar order. */
export const SETTINGS_TABS = [
  "appearance",
  "editor",
  "notifications",
  "keybindings",
  "providers",
  "skills",
  "subagents",
  "computerUse",
  "sandbox",
  "networkLimits",
  "mcp",
  "memory",
  "workspace",
  "localTags",
  "eventSources",
  "daemon",
  "tools",
  "account",
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** The page settings opens on when the link names none. */
export const DEFAULT_SETTINGS_TAB: SettingsTab = "appearance";

export type SettingsNavSection = {
  titleKey: string;
  items: Array<{
    tab: SettingsTab;
    labelKey: string;
    icon: IconType;
  }>;
};

export type SettingsSearchCatalogItem = {
  id: string;
  tab: SettingsTab;
  icon: IconType;
  labelKey: string;
  sectionLabelKey: string;
  keywordKeys: string[];
  focusItemId?: NotificationSettingId;
};

export const SETTINGS_NAV_SECTIONS: SettingsNavSection[] = [
  {
    titleKey: "settings.sections.general",
    items: [
      { tab: "appearance", labelKey: "settings.items.appearance", icon: LuPalette },
      { tab: "editor", labelKey: "settings.items.editor", icon: LuPencil },
      { tab: "notifications", labelKey: "settings.items.notifications", icon: LuBell },
      { tab: "keybindings", labelKey: "settings.items.keybindings", icon: LuKeyboard },
    ],
  },
  {
    titleKey: "settings.sections.agent",
    items: [
      { tab: "providers", labelKey: "settings.items.providers", icon: LuBot },
      { tab: "skills", labelKey: "settings.items.skills", icon: LuHammer },
      { tab: "subagents", labelKey: "settings.items.subagents", icon: LuUsers },
      { tab: "computerUse", labelKey: "settings.items.computerUse", icon: LuMonitor },
      { tab: "sandbox", labelKey: "settings.items.sandbox", icon: LuFolderPen },
      { tab: "networkLimits", labelKey: "settings.items.networkLimits", icon: LuNetwork },
      { tab: "mcp", labelKey: "settings.items.mcp", icon: LuPlug },
      { tab: "memory", labelKey: "settings.items.memory", icon: LuBrain },
    ],
  },
  {
    titleKey: "settings.sections.work",
    items: [
      { tab: "workspace", labelKey: "settings.items.workspace", icon: LuGitBranch },
      { tab: "localTags", labelKey: "settings.items.localTags", icon: LuTags },
      { tab: "eventSources", labelKey: "settings.items.eventSources", icon: LuWebhook },
    ],
  },
  {
    titleKey: "settings.sections.system",
    items: [
      { tab: "daemon", labelKey: "settings.items.daemon", icon: LuCpu },
      { tab: "tools", labelKey: "settings.items.tools", icon: LuWrench },
      { tab: "account", labelKey: "settings.items.account", icon: LuUser },
    ],
  },
];

/** Pages of earlier versions that links may still name, by their focus param where it chose the panel. */
const LEGACY_CUSTOMIZE_PANELS: Record<string, SettingsTab> = {
  skills: "skills",
  agents: "subagents",
  mcp: "mcp",
};

/** Pages of earlier versions that were merged into another page. */
const MERGED_TABS: Record<string, SettingsTab> = {
  language: "appearance",
  links: "appearance",
  agentCli: "appearance",
  cli: "tools",
  terminal: "daemon",
};

function isSettingsTab(value: string | null): value is SettingsTab {
  return (SETTINGS_TABS as readonly string[]).includes(value ?? "");
}

/** The page a settings link opens: its tab, a page of an earlier version mapped to its new one, or the default. */
export function resolveSettingsTab(tab: string | null, focus: string | null): SettingsTab {
  if (isSettingsTab(tab)) return tab;
  if (tab === "customize") return LEGACY_CUSTOMIZE_PANELS[focus ?? ""] ?? "skills";
  const mergedInto = tab && Object.hasOwn(MERGED_TABS, tab) ? MERGED_TABS[tab] : undefined;
  return mergedInto ?? DEFAULT_SETTINGS_TAB;
}

const SETTINGS_TAB_SEARCH_ITEMS: SettingsSearchCatalogItem[] = SETTINGS_NAV_SECTIONS.flatMap((section) =>
  section.items.map((item) => ({
    id: `tab-${item.tab}`,
    tab: item.tab,
    icon: item.icon,
    labelKey: item.labelKey,
    sectionLabelKey: "settings.title",
    keywordKeys: [],
  })),
);

export const SETTINGS_SEARCH_CATALOG: SettingsSearchCatalogItem[] = [
  ...SETTINGS_TAB_SEARCH_ITEMS,
  ...APPEARANCE_SEARCH_ITEMS,
  ...EDITOR_SEARCH_ITEMS,
  ...NOTIFICATION_SEARCH_ITEMS,
  ...KEYBINDINGS_SEARCH_ITEMS,
  ...PROVIDERS_SEARCH_ITEMS,
  ...SKILLS_SEARCH_ITEMS,
  ...SUBAGENTS_SEARCH_ITEMS,
  ...COMPUTER_USE_SEARCH_ITEMS,
  ...SANDBOX_SEARCH_ITEMS,
  ...NETWORK_LIMITS_SEARCH_ITEMS,
  ...MCP_SEARCH_ITEMS,
  ...MEMORY_SEARCH_ITEMS,
  ...GIT_WORKSPACE_SEARCH_ITEMS,
  ...LOCAL_TAGS_SEARCH_ITEMS,
  ...EVENT_SOURCES_SEARCH_ITEMS,
  ...DAEMON_SEARCH_ITEMS,
  ...TOOLS_SEARCH_ITEMS,
  ...ACCOUNT_SEARCH_ITEMS,
];
