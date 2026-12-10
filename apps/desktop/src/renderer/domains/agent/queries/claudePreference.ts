import type { Preference } from "@renderer/domains/preferences";
import { CLAUDE_SETTINGS_KEY, type ClaudeSettings, parseClaudeSettings } from "@yishan-io/core";

/**
 * How Claude Code opens: a chat (mode B, the default) or `claude` in a terminal (mode A). The daemon reads the
 * key too, for the Claude task runs it starts, and so does the phone.
 */
export const claudePreference: Preference<ClaudeSettings> = {
  key: CLAUDE_SETTINGS_KEY,
  parse: parseClaudeSettings,
};
