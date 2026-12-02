import { afterEach, describe, expect, it, vi } from "vitest";

type TestPayload = { changedRelativePaths?: string[] };

const mocked = vi.hoisted(() => ({
  listeners: new Map<string, (payload: TestPayload) => void>(),
  unsubscribe: vi.fn(),
  invalidateLocalTaskQueries: vi.fn(async () => undefined),
  refreshLocalTaskContextsForFileChanges: vi.fn(async () => undefined),
}));

vi.mock("@renderer/transport/daemon/events", () => ({
  subscribeDaemonEvent: (topic: string, listener: (payload: TestPayload) => void) => {
    mocked.listeners.set(topic, listener);
    return mocked.unsubscribe;
  },
}));
vi.mock("../commands/localTaskCommands", () => ({
  invalidateLocalTaskQueries: mocked.invalidateLocalTaskQueries,
  refreshLocalTaskContextsForFileChanges: mocked.refreshLocalTaskContextsForFileChanges,
}));

import { startLocalTaskEventHandlers } from "./localTaskEventHandlers";

afterEach(() => {
  mocked.listeners.clear();
  vi.clearAllMocks();
});

describe("startLocalTaskEventHandlers", () => {
  it("invalidates Local Task queries on localTaskChanged", () => {
    startLocalTaskEventHandlers();
    mocked.listeners.get("localTask.changed")?.({});
    expect(mocked.invalidateLocalTaskQueries).toHaveBeenCalledOnce();
  });

  it("refreshes Task Contexts for workspace file changes", () => {
    startLocalTaskEventHandlers();
    const paths = [".my-context/task-context/task-1/notes.md"];

    mocked.listeners.get("workspace.files.changed")?.({ changedRelativePaths: paths });

    expect(mocked.refreshLocalTaskContextsForFileChanges).toHaveBeenCalledWith(paths);
  });

  it("unsubscribes every binding on teardown", () => {
    const stop = startLocalTaskEventHandlers();
    stop();
    expect(mocked.unsubscribe).toHaveBeenCalledTimes(mocked.listeners.size);
  });
});
