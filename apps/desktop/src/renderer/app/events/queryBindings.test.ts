import { afterEach, describe, expect, it, vi } from "vitest";

type TestEvent = { source: string; payload?: { changedRelativePaths?: string[] } };

const mocked = vi.hoisted(() => ({
  listeners: new Map<string, (event: TestEvent) => void>(),
  unsubscribe: vi.fn(),
  invalidateLocalTaskQueries: vi.fn(async () => undefined),
  refreshLocalTaskContextsForFileChanges: vi.fn(async () => undefined),
}));

vi.mock("@renderer/events", () => ({
  subscribeBackendEvent: (name: string, listener: (event: TestEvent) => void) => {
    mocked.listeners.set(name, listener);
    return mocked.unsubscribe;
  },
}));
vi.mock("@renderer/domains/local-task", () => ({
  invalidateLocalTaskQueries: mocked.invalidateLocalTaskQueries,
  refreshLocalTaskContextsForFileChanges: mocked.refreshLocalTaskContextsForFileChanges,
}));

import { startQueryBindings } from "./queryBindings";

afterEach(() => {
  mocked.listeners.clear();
  vi.clearAllMocks();
});

describe("startQueryBindings", () => {
  it("invalidates Local Task queries on localTaskChanged", () => {
    startQueryBindings();
    const listener = mocked.listeners.get("localTask.changed");

    listener?.({ source: "appAction" });
    expect(mocked.invalidateLocalTaskQueries).not.toHaveBeenCalled();
    listener?.({ source: "localTaskChanged" });
    expect(mocked.invalidateLocalTaskQueries).toHaveBeenCalledOnce();
  });

  it("refreshes Task Contexts for workspace file changes", () => {
    startQueryBindings();
    const paths = [".my-context/task-context/task-1/notes.md"];

    mocked.listeners.get("workspace.files.changed")?.({
      source: "workspaceFilesChanged",
      payload: { changedRelativePaths: paths },
    });

    expect(mocked.refreshLocalTaskContextsForFileChanges).toHaveBeenCalledWith(paths);
  });

  it("unsubscribes every binding on teardown", () => {
    const stop = startQueryBindings();
    stop();
    expect(mocked.unsubscribe).toHaveBeenCalledTimes(mocked.listeners.size);
  });
});
