import { DurableObject } from "cloudflare:workers";
import type { RelayEnv } from "./env";
import { nodeSessionStub } from "./stubs";

/** One node of the user as listed by GET /api/v1/me/nodes. */
export type UserNode = {
  nodeId: string;
  online: boolean;
  daemonVersion: string | null;
  /** When the daemon last connected or disconnected (ISO 8601). */
  lastSeenAt: string;
};

type NodeRow = {
  node_id: string;
  daemon_version: string;
  last_seen_at: string;
};

/**
 * Index of one user's nodes. It only remembers which nodes have connected;
 * whether a node is online is asked from its NodeSession on every list, so a
 * reset that skipped a close event can never leave a node shown online.
 */
export class UserNodes extends DurableObject<RelayEnv> {
  constructor(ctx: DurableObjectState, env: RelayEnv) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS nodes (node_id TEXT PRIMARY KEY, daemon_version TEXT NOT NULL, last_seen_at TEXT NOT NULL)",
    );
  }

  /** Records that the node's daemon connected. */
  async nodeConnected(nodeId: string, daemonVersion: string): Promise<void> {
    this.ctx.storage.sql.exec(
      `INSERT INTO nodes (node_id, daemon_version, last_seen_at) VALUES (?, ?, ?)
       ON CONFLICT (node_id) DO UPDATE SET daemon_version = excluded.daemon_version, last_seen_at = excluded.last_seen_at`,
      nodeId,
      daemonVersion,
      new Date().toISOString(),
    );
  }

  /** Records that the node's daemon disconnected. */
  async nodeDisconnected(nodeId: string): Promise<void> {
    this.ctx.storage.sql.exec("UPDATE nodes SET last_seen_at = ? WHERE node_id = ?", new Date().toISOString(), nodeId);
  }

  /**
   * Forgets a node until its daemon connects again. Returns false, and keeps the
   * node, when its daemon is connected; an unknown node counts as forgotten.
   */
  async forget(userId: string, nodeId: string): Promise<boolean> {
    const sql = this.ctx.storage.sql;
    const [row] = sql.exec<NodeRow>("SELECT * FROM nodes WHERE node_id = ?", nodeId).toArray();
    if (!row) {
      return true;
    }
    if (await nodeSessionStub(this.env, userId, nodeId).isDaemonConnected()) {
      return false;
    }
    // A daemon that connected during the check has changed last_seen_at: keep its row.
    const deleted = sql.exec("DELETE FROM nodes WHERE node_id = ? AND last_seen_at = ?", nodeId, row.last_seen_at);
    return deleted.rowsWritten > 0;
  }

  /** Lists the user's nodes with their live status, most recently seen first. */
  async list(userId: string): Promise<UserNode[]> {
    const rows = this.ctx.storage.sql
      .exec<NodeRow>("SELECT node_id, daemon_version, last_seen_at FROM nodes ORDER BY last_seen_at DESC")
      .toArray();
    const online = await Promise.all(
      rows.map((row) => nodeSessionStub(this.env, userId, row.node_id).isDaemonConnected()),
    );
    return rows.map((row, index) => ({
      nodeId: row.node_id,
      online: online[index] ?? false,
      daemonVersion: row.daemon_version || null,
      lastSeenAt: row.last_seen_at,
    }));
  }
}
