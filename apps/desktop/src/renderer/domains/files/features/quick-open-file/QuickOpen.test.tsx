// @vitest-environment jsdom

import { workspaceStore } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { renderWithAppTheme } from "@renderer/testing/renderWithAppTheme";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fileTreeStore } from "../../state/fileTreeStore";
import { quickOpenStore } from "../../state/quickOpenStore";
import { QuickOpen } from "./QuickOpen";

const mocks = vi.hoisted(() => ({ search: vi.fn(), openFile: vi.fn() }));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "file.search": (...args: unknown[]) => mocks.search(...args) });
});
vi.mock("../file-tab/openFile", () => ({ openWorkspaceFile: mocks.openFile }));

const result = (path: string) => ({ path, score: 1, highlightedPathIndexes: [], isDirectory: path.endsWith("/") });
const requestSearch = () => act(() => quickOpenStore.getState().open());

async function search(query: string) {
  const input = await screen.findByRole("textbox", { name: "files.search.placeholder" });
  fireEvent.change(input, { target: { value: query } });
  await waitFor(() => expect(mocks.search).toHaveBeenCalled());
  return input;
}

describe("QuickOpen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    quickOpenStore.getState().close();
    seedWorkspaces([{ id: "workspace-1", localPath: "/repo" } as never]);
    workspaceStore.setState({ activeWorkspaceId: "workspace-1" });
    renderWithAppTheme(<QuickOpen />);
  });

  afterEach(cleanup);

  it("opens on request with an empty query each time", async () => {
    mocks.search.mockResolvedValue([]);
    expect(screen.queryByRole("textbox")).toBeNull();

    requestSearch();
    await search("missing");
    expect(await screen.findByText("files.search.empty")).toBeTruthy();
    expect(screen.queryByTestId("file-quick-open-results")).toBeNull();

    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    requestSearch();
    expect((await screen.findByRole<HTMLInputElement>("textbox")).value).toBe("");
  });

  it("opens the result picked with the keyboard and closes", async () => {
    mocks.search.mockResolvedValue([result("a.ts"), result("b.ts")]);
    requestSearch();
    const input = await search("ts");
    await screen.findByRole("button", { name: "b.ts" });

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(mocks.openFile).toHaveBeenCalledWith({ workspaceId: "workspace-1", path: "b.ts", isPreview: true });
    expect(fileTreeStore.getState().selectedPath).toBe("b.ts");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("reveals a folder in the tree instead of opening it", async () => {
    mocks.search.mockResolvedValue([result("src/")]);
    requestSearch();
    await search("src");
    fireEvent.click(await screen.findByRole("button", { name: "src/" }));

    expect(mocks.openFile).not.toHaveBeenCalled();
    expect(fileTreeStore.getState().expandedPaths["workspace-1"]).toEqual(["src"]);
  });

  it("closes on Escape", async () => {
    requestSearch();
    fireEvent.keyDown(await screen.findByRole("textbox"), { key: "Escape" });
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
