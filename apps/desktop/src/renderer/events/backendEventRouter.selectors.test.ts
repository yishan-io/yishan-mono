import { describe, expect, it, vi } from "vitest";
import { subscribeAppActionEvent, subscribeInAppNotificationEvent } from "./backendEventRouter.selectors";

const mocked = vi.hoisted(() => {
  const callbacksByName: Record<string, (event: { source: string; payload: unknown }) => void> = {};
  const subscribeBackendEvent = vi.fn(
    (name: string, listener: (event: { source: string; payload: unknown }) => void) => {
      callbacksByName[name] = listener;
      return () => {
        delete callbacksByName[name];
      };
    },
  );

  return {
    callbacksByName,
    subscribeBackendEvent,
  };
});

vi.mock("./backendEventRouter", () => ({
  subscribeBackendEvent: mocked.subscribeBackendEvent,
}));

describe("backendEventSubscriptions", () => {
  it("subscribes each helper to the expected normalized event name", () => {
    const listeners = [subscribeAppActionEvent(vi.fn()), subscribeInAppNotificationEvent(vi.fn())];

    expect(mocked.subscribeBackendEvent).toHaveBeenCalledWith("app.action", expect.any(Function));
    expect(mocked.subscribeBackendEvent).toHaveBeenCalledWith("notification.event", expect.any(Function));

    for (const unsubscribe of listeners) {
      unsubscribe();
    }
  });

  it("forwards payload only for the matching notification event source", () => {
    const onNotification = vi.fn();
    subscribeInAppNotificationEvent(onNotification);

    const callback = mocked.callbacksByName["notification.event"];
    if (!callback) {
      throw new Error("Expected notification.event callback to be registered");
    }

    callback({ source: "appAction", payload: { action: "wrong" } });
    callback({ source: "notificationEvent", payload: { id: "n-1" } });

    expect(onNotification).toHaveBeenCalledTimes(1);
    expect(onNotification).toHaveBeenCalledWith({ id: "n-1" });
  });
});
