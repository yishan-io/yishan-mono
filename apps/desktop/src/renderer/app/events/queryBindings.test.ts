import { afterEach, describe, expect, it, vi } from "vitest";

type TestPayload = { changedRelativePaths?: string[] };

const mocked = vi.hoisted(() => ({
  listeners: new Map<string, (payload: TestPayload) => void>(),
  unsubscribe: vi.fn(),
  invalidateLocalTaskQueries: vi.fn(async () => undefined),
  refreshLocalTaskContextsForFileChanges: vi.fn(async () => undefined),
}));

vi.mock("@renderer/transport/daemon/daemonEvents", () => ({
  subscribeDaemonEvent: (topic: string, listener: (payload: TestPayload) => void) => {
    mocked.listeners.set(topic, listener);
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
    mocked.listeners.get("localTask.changed")?.({});
    expect(mocked.invalidateLocalTaskQueries).toHaveBeenCalledOnce();
  });

  it("refreshes Task Contexts for workspace file changes", () => {
    startQueryBindings();
    const paths = [".my-context/task-context/task-1/notes.md"];

    mocked.listeners.get("workspace.files.changed")?.({ changedRelativePaths: paths });

    expect(mocked.refreshLocalTaskContextsForFileChanges).toHaveBeenCalledWith(paths);
  });

  it("unsubscribes every binding on teardown", () => {
    const stop = startQueryBindings();
    stop();
    expect(mocked.unsubscribe).toHaveBeenCalledTimes(mocked.listeners.size);
  });
});
