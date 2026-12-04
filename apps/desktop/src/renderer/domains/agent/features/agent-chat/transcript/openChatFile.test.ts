// @vitest-environment jsdom

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { notifyChatFileWorkspaceUnavailable, openChatFileTab } from "./openChatFile";

const openChatMocks = vi.hoisted(() => ({
  resolveChatFilePath: vi.fn(),
  openWorkspaceFile: vi.fn(() => "file-key"),
  showToast: vi.fn(),
}));

vi.mock("./resolveChatFilePath", () => ({
  resolveChatFilePath: openChatMocks.resolveChatFilePath,
}));

vi.mock("../../../../files/features/file-tab/openFile", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../files/features/file-tab/openFile")>();
  return { ...actual, openWorkspaceFile: openChatMocks.openWorkspaceFile };
});

vi.mock("@renderer/toast/toastStore", () => ({
  showToast: openChatMocks.showToast,
}));

beforeAll(async () => {
  const { initI18n, i18n } = await import("@renderer/i18n");
  await initI18n();
  await i18n.changeLanguage("en");
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("openChatFile", () => {
  it("notifies when a chat is not associated with an open workspace", () => {
    notifyChatFileWorkspaceUnavailable();

    expect(openChatMocks.showToast).toHaveBeenCalledWith({
      severity: "error",
      title: "Unable to open file",
      message: "This chat is not associated with an open workspace.",
    });
  });

  it("openChatFileTab opens the resolved file in the resolved workspace", async () => {
    openChatMocks.resolveChatFilePath.mockResolvedValueOnce({
      status: "found",
      path: "src/db/index.ts",
      content: "db content",
    });

    const key = await openChatFileTab({ workspaceId: "workspace-1", relativePath: "db/index.ts" });

    expect(openChatMocks.openWorkspaceFile).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      path: "src/db/index.ts",
      content: "db content",
    });
    expect(key).toBe("file-key");
  });

  it("openChatFileTab notifies when the referenced file does not exist", async () => {
    openChatMocks.resolveChatFilePath.mockResolvedValueOnce({ status: "not-found" });

    await openChatFileTab({ workspaceId: "workspace-1", relativePath: "db/index.ts" });

    expect(openChatMocks.openWorkspaceFile).not.toHaveBeenCalled();
  });

  it("openChatFileTab notifies separately when the file could not be loaded", async () => {
    openChatMocks.resolveChatFilePath.mockResolvedValueOnce({ status: "unavailable" });

    await openChatFileTab({ workspaceId: "workspace-1", relativePath: "db/index.ts" });

    expect(openChatMocks.openWorkspaceFile).not.toHaveBeenCalled();
  });
});
