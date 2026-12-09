/** Where a tapped notification leads: a computer, a workspace on it, and maybe one session tab. */
export type NotificationTarget = {
  nodeId: string;
  workspaceId: string;
  /** The tab key, as the workspace's tabs name it (`ys:<id>` or `terminal:<id>`); null opens the workspace. */
  sessionKey: string | null;
};

const SESSION_KEY_PREFIXES: Record<string, string> = { ys: "ys", claude: "terminal" };

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/** Reads the data api-service puts in a push (`nodeId`, `workspaceId`, `sessionId`, `sessionKind`); null if it is not one. */
export function parseNotificationTarget(data: unknown): NotificationTarget | null {
  if (typeof data !== "object" || data === null) return null;
  const fields = data as Record<string, unknown>;
  const nodeId = text(fields.nodeId);
  const workspaceId = text(fields.workspaceId);
  if (!nodeId || !workspaceId) return null;
  const sessionId = text(fields.sessionId);
  const prefix = SESSION_KEY_PREFIXES[text(fields.sessionKind) ?? ""];
  return { nodeId, workspaceId, sessionKey: sessionId && prefix ? `${prefix}:${sessionId}` : null };
}
