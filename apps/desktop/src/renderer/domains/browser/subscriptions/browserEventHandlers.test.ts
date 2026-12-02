import { createDaemonEventTestBus } from "@renderer/transport/daemon/daemonEvents.testUtils";
import { afterEach, describe, expect, it } from "vitest";
import { browserSessionStore } from "../state/browserSessionStore";
import { startBrowserEventHandlers } from "./browserEventHandlers";

const initial = browserSessionStore.getState();

afterEach(() => {
  browserSessionStore.setState(initial, true);
});

describe("startBrowserEventHandlers", () => {
  it("opens a browser page in the workspace when the daemon asks to open a URL", () => {
    const bus = createDaemonEventTestBus();
    const stop = startBrowserEventHandlers(bus.subscribe);

    bus.emit("browser.url.open", { workspaceId: "w1", url: "http://localhost:3000", tabId: "t1", paneId: "p1" });

    expect(Object.values(browserSessionStore.getState().sessions)).toMatchObject([
      { workspaceId: "w1", url: "http://localhost:3000", reveal: true },
    ]);
    stop();
  });

  it("stops listening after teardown", () => {
    const bus = createDaemonEventTestBus();
    startBrowserEventHandlers(bus.subscribe)();

    bus.emit("browser.url.open", { workspaceId: "w1", url: "http://localhost:3000", tabId: "t1", paneId: "p1" });

    expect(bus.unsubscribed("browser.url.open")).toHaveBeenCalledTimes(1);
    expect(Object.keys(browserSessionStore.getState().sessions)).toEqual([]);
  });
});
