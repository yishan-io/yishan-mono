import { AGENT_SETTINGS_LABEL_KEY_BY_KIND } from "@renderer/ui/agent/agentIconPresentation";
import { AGENT_KINDS } from "@yishan-io/core";
import {
  LuBot,
  LuBrain,
  LuFolderPen,
  LuHammer,
  LuMonitor,
  LuNetwork,
  LuPlug,
  LuTerminal,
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

export const NETWORK_LIMITS_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "network-limits",
    tab: "networkLimits",
    icon: LuNetwork,
    labelKey: "settings.networkLimits.title",
    sectionLabelKey: "settings.items.networkLimits",
    keywordKeys: [
      "settings.networkLimits.description",
      "settings.networkLimits.keywords",
      "settings.networkLimits.domains.title",
      "settings.networkLimits.reached.title",
    ],
  },
];

export const SANDBOX_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "sandbox",
    tab: "sandbox",
    icon: LuFolderPen,
    labelKey: "settings.sandbox.title",
    sectionLabelKey: "settings.items.sandbox",
    keywordKeys: [
      "settings.sandbox.description",
      "settings.sandbox.keywords",
      "settings.sandbox.folders.title",
      "settings.sandbox.writes.title",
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

export const AGENT_CLI_SEARCH_ITEMS: SettingsSearchCatalogItem[] = [
  {
    id: "cli-agents",
    tab: "agentCli",
    icon: LuTerminal,
    labelKey: "settings.cli.agentsTitle",
    sectionLabelKey: "settings.items.agentCli",
    keywordKeys: [
      "settings.agents.description",
      "settings.agents.status.detected",
      "settings.agents.status.notDetected",
      "settings.agents.inUse",
    ],
  },
  ...AGENT_KINDS.map((agentKind) => ({
    id: `cli-agent-${agentKind}`,
    tab: "agentCli" as const,
    icon: LuTerminal,
    labelKey: AGENT_SETTINGS_LABEL_KEY_BY_KIND[agentKind],
    sectionLabelKey: "settings.items.agentCli",
    keywordKeys: ["settings.agents.inUse", "settings.agents.status.detected", "settings.agents.status.notDetected"],
  })),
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
