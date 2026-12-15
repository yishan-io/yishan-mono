import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { FolderView } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFoldersView } from "./MemoryFoldersView";

const mocked = vi.hoisted(() => ({
  list: vi.fn(),
  set: vi.fn(),
  pickFolder: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) => (options?.count === undefined ? key : `${key}:${options.count}`),
  }),
}));

vi.mock("@renderer/domains/workspace", () => ({
  useProjects: () => [{ id: "p1", name: "Yishan" }],
}));

vi.mock("@renderer/transport/host/bridge", () => ({
  getDesktopHostBridge: () => ({ window: { pickFolder: mocked.pickFolder } }),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "memory.listFolders": mocked.list,
    "memory.setFolders": mocked.set,
  })),
);

const FOLDERS: FolderView[] = [
  { scope: "user", path: "/notes/vault", files: 12 },
  { scope: "project", projectId: "p1", path: "/notes/gone", files: 0, problem: "missing" },
];

describe("MemoryFoldersView", () => {
  beforeEach(() => {
    mocked.list.mockResolvedValue({ folders: FOLDERS });
    mocked.set.mockImplementation(async ({ paths }: { paths: string[] }) => ({
      folders: [...paths.map((path) => ({ scope: "user", path, files: 1 })), FOLDERS[1]],
    }));
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the folders of the chosen scope, with their warnings", async () => {
    renderWithQueryClient(<MemoryFoldersView />);

    expect(await screen.findByText("/notes/vault")).toBeTruthy();
    expect(screen.getByText("settings.memory.folders.files:12")).toBeTruthy();
    expect(screen.queryByText("/notes/gone")).toBeNull();

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "settings.memory.folders.scope" }));
    fireEvent.click(within(screen.getByRole("listbox")).getByText("Yishan"));

    expect(await screen.findByText("/notes/gone")).toBeTruthy();
    expect(screen.getByText("settings.memory.folders.problems.missing")).toBeTruthy();
    expect(screen.queryByText("/notes/vault")).toBeNull();
  });

  it("links a picked folder and unlinks one", async () => {
    mocked.pickFolder.mockResolvedValue("/notes/second");
    renderWithQueryClient(<MemoryFoldersView />);
    await screen.findByText("/notes/vault");

    fireEvent.click(screen.getByRole("button", { name: "settings.memory.folders.add" }));
    await waitFor(() => {
      expect(mocked.set).toHaveBeenCalledWith({ scope: "user", paths: ["/notes/vault", "/notes/second"] });
    });
    expect(await screen.findByText("/notes/second")).toBeTruthy();

    const [removeFirst] = screen.getAllByRole("button", { name: "settings.memory.folders.remove" });
    if (!removeFirst) throw new Error("no remove button");
    fireEvent.click(removeFirst);
    await waitFor(() => {
      expect(mocked.set).toHaveBeenLastCalledWith({ scope: "user", paths: ["/notes/second"] });
    });
  });
});
