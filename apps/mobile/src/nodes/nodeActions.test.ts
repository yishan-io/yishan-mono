import { beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ forgetNode: vi.fn(), load: vi.fn(), clear: vi.fn() }));

vi.mock("@/auth/authActions", () => ({ runAuthorized: (call: (token: string) => unknown) => call("access-1") }));
vi.mock("@/nodes/nodesClient", () => ({ nodesApi: { forgetNode: mocked.forgetNode } }));
vi.mock("@/nodes/lastNodeStorage", () => ({ lastNodeStorage: { load: mocked.load, clear: mocked.clear } }));

const { NodeOnlineError } = await import("./errors");
const { forgetOfflineNode } = await import("./nodeActions");
const { lastNodeQueryKey, nodesQueryKey } = await import("./queryKeys");
const { queryClient } = await import("@/queryClient");

const nodes = ["n1", "n2"].map((nodeId) => ({ nodeId, online: false, daemonVersion: null, lastSeenAt: "" }));
const isListStale = () => queryClient.getQueryState(nodesQueryKey)?.isInvalidated;

beforeEach(() => {
  vi.resetAllMocks();
  queryClient.clear();
  queryClient.setQueryData(nodesQueryKey, nodes);
  queryClient.setQueryData(lastNodeQueryKey, "n1");
  mocked.load.mockResolvedValue("n1");
});

describe("forgetOfflineNode", () => {
  it("takes the computer off the list, reads the list again and clears the last choice", async () => {
    await forgetOfflineNode("n1");
    expect(mocked.forgetNode).toHaveBeenCalledWith("access-1", "n1");
    expect(queryClient.getQueryData(nodesQueryKey)).toEqual([nodes[1]]);
    expect(isListStale()).toBe(true);
    expect(mocked.clear).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(lastNodeQueryKey)).toBeNull();
  });

  it("keeps the last choice when another computer is forgotten", async () => {
    await forgetOfflineNode("n2");
    expect(mocked.clear).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(lastNodeQueryKey)).toBe("n1");
  });

  it("keeps the computer and reads the list again when it came online", async () => {
    mocked.forgetNode.mockRejectedValue(new NodeOnlineError());
    await expect(forgetOfflineNode("n1")).rejects.toThrow(NodeOnlineError);
    expect(queryClient.getQueryData(nodesQueryKey)).toEqual(nodes);
    expect(isListStale()).toBe(true);
    expect(mocked.clear).not.toHaveBeenCalled();
  });
});
