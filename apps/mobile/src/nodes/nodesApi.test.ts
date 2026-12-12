import { describe, expect, it, vi } from "vitest";

import { isUnauthorizedError } from "@/auth/authApi";
import { NodeOnlineError } from "@/nodes/errors";
import { createNodesApi } from "@/nodes/nodesApi";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("createNodesApi", () => {
  it("lists the nodes with the access token and drops malformed entries", async () => {
    const fetchFunction = vi.fn(async () =>
      jsonResponse(200, {
        nodes: [
          { nodeId: "node-1", online: true, daemonVersion: "0.29.0", lastSeenAt: "2026-12-09T00:00:00Z" },
          { nodeId: "node-2", online: false, daemonVersion: "", lastSeenAt: "2026-12-08T00:00:00Z" },
          { nodeId: "", online: true, lastSeenAt: "2026-12-08T00:00:00Z" },
        ],
      }),
    );
    const api = createNodesApi("https://relay.example/", fetchFunction);

    const nodes = await api.listNodes("access-1");

    expect(fetchFunction).toHaveBeenCalledWith("https://relay.example/api/v1/me/nodes", {
      headers: { Authorization: "Bearer access-1" },
    });
    expect(nodes).toEqual([
      { nodeId: "node-1", online: true, daemonVersion: "0.29.0", lastSeenAt: "2026-12-09T00:00:00Z" },
      { nodeId: "node-2", online: false, daemonVersion: null, lastSeenAt: "2026-12-08T00:00:00Z" },
    ]);
  });

  it("reports a refused token as unauthorized so the caller refreshes and retries", async () => {
    const api = createNodesApi("https://relay.example", async () => jsonResponse(401, { error: "unauthorized" }));

    const error = await api.listNodes("old").catch((caught: unknown) => caught);

    expect(isUnauthorizedError(error)).toBe(true);
  });

  it("fails on a body without a node list", async () => {
    const api = createNodesApi("https://relay.example", async () => jsonResponse(200, { items: [] }));

    await expect(api.listNodes("access-1")).rejects.toThrow("Loading your computers returned no list");
  });

  it("forgets a node by its encoded id", async () => {
    const fetchFunction = vi.fn(async () => new Response(null, { status: 204 }));
    await createNodesApi("https://relay.example/", fetchFunction).forgetNode("access-1", "node/1");
    expect(fetchFunction).toHaveBeenCalledWith("https://relay.example/api/v1/me/nodes/node%2F1", {
      method: "DELETE",
      headers: { Authorization: "Bearer access-1" },
    });
  });

  it("tells an online node and a refused token apart from other failures", async () => {
    const forgetWith = (status: number) =>
      createNodesApi("https://relay.example", async () => jsonResponse(status, {}))
        .forgetNode("access-1", "node-1")
        .catch((caught: unknown) => caught);
    expect(await forgetWith(409)).toBeInstanceOf(NodeOnlineError);
    expect(isUnauthorizedError(await forgetWith(401))).toBe(true);
    expect(await forgetWith(500)).toMatchObject({ status: 500 });
  });
});
