import { afterEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({
  listeners: new Map<string, (event: { source: string }) => void>(),
  unsubscribe: vi.fn(),
  invalidateLocalTaskQueries: vi.fn(async () => undefined),
}));

vi.mock("@renderer/events", () => ({
  subscribeBackendEvent: (name: string, listener: (event: { source: string }) => void) => {
    mocked.listeners.set(name, listener);
    return mocked.unsubscribe;
  },
}));
vi.mock("@renderer/domains/local-task", () => ({
  invalidateLocalTaskQueries: mocked.invalidateLocalTaskQueries,
}));

import { startQueryBindings } from "./queryBindings";

afterEach(() => {
  mocked.listeners.clear();
  vi.clearAllMocks();
});

describe("startQueryBindings", () => {
  it("invalidates Local Task queries on localTaskChanged and unsubscribes on teardown", () => {
    const stop = startQueryBindings();
    const listener = mocked.listeners.get("localTask.changed");

    listener?.({ source: "appAction" });
    expect(mocked.invalidateLocalTaskQueries).not.toHaveBeenCalled();
    listener?.({ source: "localTaskChanged" });
    expect(mocked.invalidateLocalTaskQueries).toHaveBeenCalledOnce();

    stop();
    expect(mocked.unsubscribe).toHaveBeenCalledOnce();
  });
});
