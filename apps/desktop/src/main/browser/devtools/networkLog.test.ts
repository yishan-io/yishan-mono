import { describe, expect, it } from "vitest";
import { NetworkLog } from "./networkLog";

function send(log: NetworkLog, id: string, url: string, load = 1, extra: Record<string, unknown> = {}) {
  log.handle(
    "Network.requestWillBeSent",
    { requestId: id, request: { method: "GET", url }, type: "Fetch", timestamp: 10, wallTime: 1000, ...extra },
    load,
  );
}

describe("NetworkLog", () => {
  it("follows a request from start to response and finish", () => {
    const log = new NetworkLog();
    send(log, "1", "http://x/api");
    log.handle(
      "Network.responseReceived",
      {
        requestId: "1",
        type: "Fetch",
        response: { status: 500, statusText: "Server Error", mimeType: "application/json" },
      },
      1,
    );
    log.handle("Network.loadingFinished", { requestId: "1", timestamp: 10.25, encodedDataLength: 120 }, 1);

    expect(log.get("1")).toEqual({
      id: "1",
      method: "GET",
      url: "http://x/api",
      resourceType: "Fetch",
      status: 500,
      statusText: "Server Error",
      mimeType: "application/json",
      durationMs: 250,
      encodedBytes: 120,
      startedAt: 1_000_000,
      load: 1,
    });
  });

  it("records why a request failed", () => {
    const log = new NetworkLog();
    send(log, "1", "http://x/a");
    log.handle(
      "Network.loadingFailed",
      { requestId: "1", timestamp: 11, errorText: "net::ERR_FAILED", blockedReason: "mixed-content" },
      1,
    );
    send(log, "2", "http://x/b");
    log.handle("Network.loadingFailed", { requestId: "2", errorText: "", canceled: true }, 1);

    expect(log.get("1")).toMatchObject({ failure: "net::ERR_FAILED, mixed-content", durationMs: 1000 });
    expect(log.get("2")?.failure).toBe("canceled");
  });

  it("continues a redirected request under its id with the new URL and keeps its start", () => {
    const log = new NetworkLog();
    send(log, "1", "http://x/old");
    send(log, "1", "http://x/new", 2, { wallTime: 2000, timestamp: 20 });

    expect(log.get("1")).toMatchObject({ url: "http://x/new", startedAt: 1_000_000, load: 1 });
  });

  it("lists failed requests of the current load by default, filtered and limited", () => {
    const log = new NetworkLog();
    send(log, "ok", "http://x/ok", 2);
    log.handle("Network.responseReceived", { requestId: "ok", response: { status: 200 } }, 2);
    send(log, "old", "http://x/api/old", 1);
    log.handle("Network.loadingFailed", { requestId: "old", errorText: "net::ERR" }, 1);
    for (const id of ["a", "b"]) {
      send(log, id, `http://x/api/${id}`, 2);
      log.handle("Network.responseReceived", { requestId: id, response: { status: 404 } }, 2);
    }

    expect(log.query({}, 2).requests.map((r) => r.id)).toEqual(["a", "b"]);
    expect(log.query({ failedOnly: false, limit: 2 }, 2)).toMatchObject({ omitted: 1 });
    expect(log.query({ urlContains: "/api/", includeEarlierLoads: true }, 2).requests.map((r) => r.id)).toEqual([
      "old",
      "a",
      "b",
    ]);
  });

  it("drops the oldest requests over capacity and ignores events without a request id", () => {
    const log = new NetworkLog(2);
    for (const id of ["1", "2", "3"]) send(log, id, `http://x/${id}`);

    expect(log.get("1")).toBeUndefined();
    expect(log.query({ failedOnly: false }, 1).requests.map((r) => r.id)).toEqual(["2", "3"]);
    expect(log.handle("Network.dataReceived", {}, 1)).toBe(false);
  });
});
