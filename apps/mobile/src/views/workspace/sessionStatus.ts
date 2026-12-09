import type { ReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";

import type { SessionKind, SessionStatus } from "@/workspaces/workspaceSessions";

export const STATUS_LABELS: Record<SessionStatus, string> = {
  waiting: "Waiting for you",
  working: "Working",
  idle: "Idle",
  exited: "Exited",
};

export const KIND_LABELS: Record<SessionKind, string> = {
  ys: "ys",
  claude: "Claude Code",
  terminal: "Terminal",
};

/** The color of a status: amber waits for the user, blue works; others are quiet. */
export function statusColor(status: SessionStatus, tokens: ReactNativeThemeTokens): string {
  if (status === "waiting") return tokens.colors.tag.amber;
  if (status === "working") return tokens.colors.tag.blue;
  return tokens.colors.textSecondary;
}
