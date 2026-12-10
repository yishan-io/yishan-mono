import type { ReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";
import type { TFunction } from "i18next";

import type { SessionKind, SessionStatus, WorkspaceSession } from "@/workspaces/workspaceSessions";

const KIND_KEYS: Record<SessionKind, string> = {
  ys: "sessions.kind.ys",
  claude: "common.agents.claude",
  terminal: "terminal.title",
};

/** A session's status in words. */
export function statusLabel(status: SessionStatus, t: TFunction): string {
  return t(`sessions.status.${status}`);
}

/** What runs in a session, in words. */
export function kindLabel(kind: SessionKind, t: TFunction): string {
  return t(KIND_KEYS[kind]);
}

/** A session's title; an unnamed chat or terminal gets a default one. */
export function sessionTitle(session: WorkspaceSession, t: TFunction): string {
  if (session.title) return session.title;
  return session.kind === "ys" ? t("sessions.newChat") : kindLabel(session.kind, t);
}

/** The color of a status: amber waits for the user, blue works; others are quiet. */
export function statusColor(status: SessionStatus, tokens: ReactNativeThemeTokens): string {
  if (status === "waiting") return tokens.colors.tag.amber;
  if (status === "working") return tokens.colors.tag.blue;
  return tokens.colors.textSecondary;
}
