/**
 * providers module — internal module API (desktop9).
 */
export type { ThinkingLevel } from "./agentThinkingLevels";
export {
  THINKING_LEVELS,
  getSupportedThinkingLevels,
  isThinkingLevelSupported,
  clampThinkingLevel,
  formatSupportedThinkingLevels,
} from "./agentThinkingLevels";

export {
  DEFAULT_AGENT_COMMANDS,
  AGENT_KINDS_WITH_DEDICATED_SETTINGS_SECTION,
  createDefaultAgentInUseByKind,
} from "./agentSettings";
