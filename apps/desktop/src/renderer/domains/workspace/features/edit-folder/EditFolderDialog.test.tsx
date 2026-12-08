// @vitest-environment jsdom

import { buildWorkspace } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditFolderDialog } from "./EditFolderDialog";

const mocked = vi.hoisted(() => ({ updateFolder: vi.fn() }));

vi.mock("../../mutations/workspaceMutations", () => ({ updateFolder: mocked.updateFolder }));
vi.mock("@renderer/app/contracts/dialogs", () => ({ useDialogRegistration: () => undefined }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

function renderWithQueryClient(element: ReactElement) {
  return render(<QueryClientProvider client={new QueryClient()}>{element}</QueryClientProvider>);
}

// Unmount every dialog so no React or MUI work outlives the jsdom environment.
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("EditFolderDialog", () => {
  it("sends only the fields that changed", async () => {
    mocked.updateFolder.mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    const folder = buildWorkspace({ id: "folder-1", kind: "folder", name: "notes", icon: "bot", color: "#40A02B" });
    renderWithQueryClient(<EditFolderDialog folder={folder} onClose={onClose} />);

    const save = screen.getByRole("button", { name: /common.actions.save/ });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: " Review bot " } });
    fireEvent.click(save);

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocked.updateFolder).toHaveBeenCalledWith("folder-1", { name: "Review bot" });
  });

  it("starts a folder without a look on the folder icon and no color", () => {
    const folder = buildWorkspace({ id: "folder-1", kind: "folder", name: "notes" });
    renderWithQueryClient(<EditFolderDialog folder={folder} onClose={vi.fn()} />);

    const save = screen.getByRole("button", { name: /common.actions.save/ }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(screen.getByRole("button", { name: "project.config.noColor" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("clears the color when no color is chosen", async () => {
    mocked.updateFolder.mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    const folder = buildWorkspace({ id: "folder-1", kind: "folder", name: "notes", icon: "bot", color: "#40A02B" });
    renderWithQueryClient(<EditFolderDialog folder={folder} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "project.config.noColor" }));
    fireEvent.click(screen.getByRole("button", { name: /common.actions.save/ }));

    // Wait for the save to settle, not only to start, so its renders finish inside the test.
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocked.updateFolder).toHaveBeenCalledWith("folder-1", { color: "" });
  });
});
