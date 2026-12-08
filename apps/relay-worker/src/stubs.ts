import type { RelayEnv } from "./env";

/** The NodeSession of one (user, node). The name is a JSON pair so ids containing separators cannot collide. */
export function nodeSessionStub(env: RelayEnv, userId: string, nodeId: string) {
  return env.NODE_SESSION.get(env.NODE_SESSION.idFromName(JSON.stringify([userId, nodeId])));
}

/** The UserNodes index of one user. */
export function userNodesStub(env: RelayEnv, userId: string) {
  return env.USER_NODES.get(env.USER_NODES.idFromName(userId));
}
