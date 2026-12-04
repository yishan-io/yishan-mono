// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fileSessionKey, fileSessionStore } from "../../state/fileSessionStore";
import { openWorkspaceFile } from "./openFile";

const mocks = vi.hoisted(() => ({
  writeFile: vi.fn(),
  activeWorkspaceId: "w-active",
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "file.write": mocks.writeFile,
  });
});

vi.mock("@renderer/domains/workspace", () => ({
  workspaceStore: { getState: () => ({ activeWorkspaceId: mocks.activeWorkspaceId }) },
}));

const initial = fileSessionStore.getState();
const sessions = () => fileSessionStore.getState().sessions;

beforeEach(() => {
  mocks.activeWorkspaceId = "w-active";
});

afterEach(() => {
  fileSessionStore.setState(initial, true);
  vi.clearAllMocks();
});

describe("openWorkspaceFile", () => {
  it.each([
    ["src/a.ts", "file", undefined],
    ["README.md", "file", undefined],
    ["notes.excalidraw", "file", undefined],
    ["data/main.sqlite", "file", "type"],
    ["img/logo.png", "media", undefined],
    ["clips/demo.mp4", "media", undefined],
    ["sound/theme.mp3", "media", undefined],
  ])("sorts %s into the %s view (unsupported: %s)", (path, view, unsupported) => {
    const key = openWorkspaceFile({ workspaceId: "w1", path });

    expect(key).toBe(fileSessionKey("w1", path));
    expect(sessions()[key as string]).toMatchObject({ view, unsupported });
  });

  it("defaults to the selected workspace", () => {
    const key = openWorkspaceFile({ path: "a.ts" });

    expect(sessions()[key as string]?.workspaceId).toBe("w-active");
  });

  it("does nothing without a workspace or a path", () => {
    mocks.activeWorkspaceId = "";
    expect(openWorkspaceFile({ path: "a.ts" })).toBeNull();
    expect(openWorkspaceFile({ workspaceId: "w1", path: "  " })).toBeNull();
    expect(sessions()).toEqual({});
  });

  it("passes preview, content and the ignored flag to the session; media never takes content", () => {
    const file = openWorkspaceFile({ workspaceId: "w1", path: "a.ts", isPreview: true, content: "x", isIgnored: true });
    const media = openWorkspaceFile({ workspaceId: "w1", path: "a.png", content: "x" });

    expect(sessions()[file as string]).toMatchObject({
      isPreview: true,
      content: "x",
      isLoaded: true,
      isIgnored: true,
    });
    expect(sessions()[media as string]).toMatchObject({ isPreview: false, content: "" });
  });

  it("opens a png linked from a document as media, not as text", () => {
    const key = openWorkspaceFile({ workspaceId: "w1", path: "docs/diagram.png" });
    expect(sessions()[key as string]?.view).toBe("media");
  });
});
