import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import type { BrowserAgentRequest } from "@shared/contracts/browserAgent";
import { describe, expect, it, vi } from "vitest";
import { startBrowserAgentHost } from "./browserAgentHost";

function setup(run: (request: BrowserAgentRequest) => Promise<unknown>) {
  const bus = createDaemonEventTestBus();
  let statusListener: (status: "connected" | "connecting" | "disconnected") => void = () => undefined;
  const call = vi.fn(async (..._args: unknown[]) => ({}));
  const client = {
    call,
    subscribeConnectionStatus: (listener: typeof statusListener) => {
      statusListener = listener;
      return () => undefined;
    },
  } as never;
  const stop = startBrowserAgentHost({ subscribe: bus.subscribe, client, run });
  return { bus, call, stop, setStatus: (status: Parameters<typeof statusListener>[0]) => statusListener(status) };
}

const request: BrowserAgentRequest = { requestId: "r1", workspaceId: "ws", op: "list", args: {} };

describe("startBrowserAgentHost", () => {
  it("attaches as the browser host on every connect", () => {
    const { call, setStatus } = setup(async () => ({}));
    setStatus("connecting");
    setStatus("connected");
    setStatus("disconnected");
    setStatus("connected");

    expect(call.mock.calls).toEqual([["browser.attachHost"], ["browser.attachHost"]]);
  });

  it("answers a request with its result or its error", async () => {
    const run = vi.fn(async (r: BrowserAgentRequest) => {
      if (r.requestId === "bad") throw new Error("No browser tab is open in this workspace");
      return { tabs: [] };
    });
    const { bus, call } = setup(run);

    bus.emit("browser.agent.request", request);
    bus.emit("browser.agent.request", { ...request, requestId: "bad" });

    await vi.waitFor(() => expect(call).toHaveBeenCalledTimes(2));
    expect(call).toHaveBeenCalledWith("browser.respond", { requestId: "r1", result: { tabs: [] } });
    expect(call).toHaveBeenCalledWith("browser.respond", {
      requestId: "bad",
      error: "No browser tab is open in this workspace",
    });
  });

  it("stops listening when stopped", () => {
    const { bus, stop } = setup(async () => ({}));
    stop();
    expect(bus.unsubscribed("browser.agent.request")).toHaveBeenCalled();
  });
});
