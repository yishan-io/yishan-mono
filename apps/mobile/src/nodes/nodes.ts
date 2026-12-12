import type { TFunction } from "i18next";

/** One of the user's computers, as the relay lists it (`GET /api/v1/me/nodes`). */
export type UserNode = {
  nodeId: string;
  online: boolean;
  daemonVersion: string | null;
  /** When the daemon last connected or disconnected (ISO 8601). */
  lastSeenAt: string;
};

const SHORT_NODE_ID_LENGTH = 8;

/** Reads the relay's node list; entries that are not nodes are left out. */
export function parseUserNodes(body: unknown): UserNode[] | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const { nodes } = body as Record<string, unknown>;
  if (!Array.isArray(nodes)) {
    return null;
  }
  return nodes.flatMap((entry: unknown) => {
    const node = parseUserNode(entry);
    return node ? [node] : [];
  });
}

function parseUserNode(entry: unknown): UserNode | null {
  if (typeof entry !== "object" || entry === null) {
    return null;
  }
  const { nodeId, online, daemonVersion, lastSeenAt } = entry as Record<string, unknown>;
  if (typeof nodeId !== "string" || nodeId === "" || typeof online !== "boolean" || typeof lastSeenAt !== "string") {
    return null;
  }
  return {
    nodeId,
    online,
    daemonVersion: typeof daemonVersion === "string" && daemonVersion !== "" ? daemonVersion : null,
    lastSeenAt,
  };
}

/** Whether the user can forget this computer; the relay refuses one that is online. */
export function canForgetNode(node: UserNode): boolean {
  return !node.online;
}

/** A short label for a node; the relay knows no computer names yet, only the daemon id. */
export function shortNodeId(nodeId: string): string {
  return nodeId.slice(0, SHORT_NODE_ID_LENGTH);
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** How long ago a node was last seen, as the desktop's `common.time` words ("just now", "5m ago", "3h ago", "2d ago"). */
export function formatLastSeen(lastSeenAt: string, now: number, t: TFunction): string {
  const seenAt = Date.parse(lastSeenAt);
  if (Number.isNaN(seenAt)) {
    return t("common.time.unknown");
  }
  const elapsed = Math.max(0, now - seenAt);
  if (elapsed < MINUTE_MS) {
    return t("common.time.justNow");
  }
  if (elapsed < HOUR_MS) {
    return t("common.time.minutesAgo", { value: Math.floor(elapsed / MINUTE_MS) });
  }
  if (elapsed < DAY_MS) {
    return t("common.time.hoursAgo", { value: Math.floor(elapsed / HOUR_MS) });
  }
  return t("common.time.daysAgo", { value: Math.floor(elapsed / DAY_MS) });
}
