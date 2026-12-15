import {
  LuBot,
  LuBrain,
  LuFolderPen,
  LuHammer,
  LuMonitor,
  LuNetwork,
  LuPlug,
  LuShieldCheck,
  LuUsers,
} from "react-icons/lu";
import type { SettingsSearchCatalogItem } from "./settingsSearchCatalog";

/** Search entries of the pages about agents, by the page that owns them. */

export const COMPUTER_USE_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "computer-use",
    tab: "computerUse",
    icon: LuMonitor,
    labelKey: "settings.customize.computerUse.title",
    sectionLabelKey: "settings.items.computerUse",
    keywordKeys: [
      "settings.customize.computerUse.description",
      "settings.customize.computerUse.keywords",
      "settings.customize.computerUse.permissions.accessibility",
      "settings.customize.computerUse.permissions.screenRecording",
    ],
  },
];

export const MCP_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "mcp-servers",
    tab: "mcp",
    icon: LuPlug,
    labelKey: "settings.customize.mcp.title",
    sectionLabelKey: "settings.items.mcp",
    keywordKeys: ["settings.customize.mcp.description", "settings.customize.mcp.keywords"],
  },
];

export const AGENT_LIMITS_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "agent-limits",
    tab: "agentLimits",
    icon: LuShieldCheck,
    labelKey: "settings.agentLimits.title",
    sectionLabelKey: "settings.items.agentLimits",
    keywordKeys: [
      "settings.agentLimits.description",
      "settings.agentLimits.keywords",
      "settings.agentLimits.default.title",
      "settings.agentLimits.projects.title",
    ],
  },
  {
    id: "agent-limits-write",
    tab: "agentLimits",
    icon: LuFolderPen,
    labelKey: "settings.sandbox.title",
    sectionLabelKey: "settings.items.agentLimits",
    keywordKeys: [
      "settings.sandbox.keywords",
      "settings.sandbox.mode.label",
      "settings.sandbox.folders.title",
      "settings.sandbox.writes.title",
    ],
  },
  {
    id: "agent-limits-network",
    tab: "agentLimits",
    icon: LuNetwork,
    labelKey: "settings.networkLimits.title",
    sectionLabelKey: "settings.items.agentLimits",
    keywordKeys: [
      "settings.networkLimits.keywords",
      "settings.networkLimits.mode.label",
      "settings.networkLimits.domains.title",
      "settings.networkLimits.reached.title",
    ],
  },
];

export const SKILLS_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "skills-manager",
    tab: "skills",
    icon: LuHammer,
    labelKey: "settings.skills.title",
    sectionLabelKey: "settings.items.skills",
    keywordKeys: [
      "settings.skills.description",
      "settings.skills.sourceLabel",
      "settings.skills.installed",
      "settings.skills.notInstalled",
      "settings.skills.official",
    ],
  },
];

export const SUBAGENTS_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "subagent-roles",
    tab: "subagents",
    icon: LuUsers,
    labelKey: "settings.customize.agents.title",
    sectionLabelKey: "settings.items.subagents",
    keywordKeys: [
      "settings.customize.agents.description",
      "settings.customize.agents.official",
      "settings.customize.agents.managed",
    ],
  },
];

export const PROVIDERS_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "providers-list",
    tab: "providers",
    icon: LuBot,
    labelKey: "settings.providers.title",
    sectionLabelKey: "settings.items.providers",
    keywordKeys: [
      "settings.providers.description",
      "settings.providers.keywords.provider",
      "settings.providers.keywords.apiKey",
      "settings.providers.keywords.model",
    ],
  },
];

export const MEMORY_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "memory-summarizer",
    tab: "memory",
    icon: LuBrain,
    labelKey: "settings.memory.title",
    sectionLabelKey: "settings.items.memory",
    keywordKeys: [
      "settings.memory.description",
      "settings.memory.summarizer.title",
      "settings.memory.summarizer.model.label",
      "settings.memory.entries.new",
      "settings.memory.history.open",
    ],
  },
  {
    id: "conversation-points",
    tab: "memory",
    icon: LuBrain,
    labelKey: "settings.points.title",
    sectionLabelKey: "settings.items.memory",
    keywordKeys: ["settings.points.description", "settings.points.enabled.label", "settings.points.model.label"],
  },
];
