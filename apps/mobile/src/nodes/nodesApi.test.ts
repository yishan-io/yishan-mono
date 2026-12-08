import { describe, expect, it, vi } from "vitest";

import { isUnauthorizedError } from "@/auth/authApi";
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
});
