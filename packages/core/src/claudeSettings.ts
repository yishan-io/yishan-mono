/**
 * How Yishan opens Claude Code: as a chat the daemon runs through Claude's
 * stream-json protocol (mode B, the default), or as interactive `claude` in a
 * terminal (mode A). The desktop app stores it in the daemon's preferences;
 * the daemon reads it for task runs (apps/cli/internal/agent/claudesettings)
 * and the phone for its new Claude tabs. Scheduled jobs always run `claude -p`.
 */
export type ClaudeOpenIn = "chat" | "terminal";

export type ClaudeSettings = { openIn: ClaudeOpenIn };

/** The preference (scope "user") that holds the settings. */
export const CLAUDE_SETTINGS_KEY = "claude.settings";

/** Reads the stored settings; anything missing or invalid opens a chat. */
export function parseClaudeSettings(stored: unknown): ClaudeSettings {
  const openIn = stored && typeof stored === "object" ? (stored as Record<string, unknown>).openIn : undefined;
  return { openIn: openIn === "terminal" ? "terminal" : "chat" };
}
