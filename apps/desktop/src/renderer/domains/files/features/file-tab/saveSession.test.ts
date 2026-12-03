import { afterEach, describe, expect, it, vi } from "vitest";
import { fileSessionStore } from "../../state/fileSessionStore";
import { saveSession } from "./saveSession";

const mocks = vi.hoisted(() => ({ writeFile: vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "file.write": mocks.writeFile });
});

const initial = fileSessionStore.getState();
const sessions = () => fileSessionStore.getState().sessions;
const open = () =>
  fileSessionStore.getState().open({ workspaceId: "w1", path: "a.ts", view: "file", isPreview: false, content: "a" });

afterEach(() => {
  fileSessionStore.setState(initial, true);
  vi.clearAllMocks();
});

describe("saveSession", () => {
  it("writes the content and marks the session saved", async () => {
    const key = open();
    fileSessionStore.getState().setContent(key, "b");
    mocks.writeFile.mockResolvedValueOnce(undefined);

    await saveSession(key, "b");

    expect(mocks.writeFile).toHaveBeenCalledWith({ workspaceId: "w1", path: "a.ts", content: "b" });
    expect(sessions()[key]).toMatchObject({ content: "b", savedContent: "b" });
  });

  it("keeps the session modified when the write fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const key = open();
    mocks.writeFile.mockRejectedValueOnce(new Error("disk full"));

    await saveSession(key, "b");

    expect(sessions()[key]).toMatchObject({ content: "a", savedContent: "a" });
    expect(error).toHaveBeenCalled();
  });
});
