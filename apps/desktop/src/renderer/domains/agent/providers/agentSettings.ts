import { AGENT_KINDS, type AgentKind } from "@yishan-io/core";

/**
 * The system-default launch command for each agent kind.
 * Custom launch commands are no longer supported; these are always used.
 */
export const DEFAULT_AGENT_COMMANDS: Record<AgentKind, string> = {
  opencode: "opencode",
  codex: "codex",
  claude: "claude",
  gemini: "gemini",
  pi: "pi",
  copilot: "copilot",
  cursor: "cursor",
};

/**
 * Agent kinds that have a dedicated section on the CLI settings page and are
 * therefore hidden from the generic agents list there.
 */
export const AGENT_KINDS_WITH_DEDICATED_SETTINGS_SECTION = new Set<AgentKind>(["pi"]);

/** Builds one default in-use map for all supported desktop agents. */
export function createDefaultAgentInUseByKind(defaultValue: boolean): Record<AgentKind, boolean> {
  return AGENT_KINDS.reduce<Record<AgentKind, boolean>>(
    (nextMap, agentKind) => {
      nextMap[agentKind] = defaultValue;
      return nextMap;
    },
    {} as Record<AgentKind, boolean>,
  );
}
