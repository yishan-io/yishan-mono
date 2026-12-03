// @vitest-environment jsdom

import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getProject } from "../../state/projectLookups";
import { ProjectConfigDialogView } from "./ProjectConfigDialogView";

const mocked = vi.hoisted(() => ({
  updateProjectConfig: vi.fn(),
  ensureProjectTaskPrefix: vi.fn(),
  copyProjectTaskPrefix: vi.fn(),
  openEntryInExternalApp: vi.fn(),
  openLocalFolderDialog: vi.fn(),
}));

vi.mock("../../commands/projectTaskPrefix", () => ({
  copyProjectTaskPrefix: mocked.copyProjectTaskPrefix,
  ensureProjectTaskPrefix: mocked.ensureProjectTaskPrefix,
}));

vi.mock("@renderer/domains/files", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/files")>();
  return {
    ...actual,
    openEntryInExternalApp: mocked.openEntryInExternalApp,
  };
});

function renderProjectConfigDialog(repoId = "repo-1") {
  const queryClient = new QueryClient();

  const project = getProject(repoId);
  if (!project) throw new Error(`${repoId} is not seeded`);

  return render(
    <QueryClientProvider client={queryClient}>
      <ProjectConfigDialogView project={project} onClose={() => {}} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ProjectConfigDialogView", () => {
  it("renders git url and repo key as static text rows", () => {
    seedWorkspaces([]);
    seedProjects([
      {
        id: "repo-1",
        name: "Core Repo",
        localPath: "/Users/test/core-repo",
        repoKey: "core-repo",
        repoUrl: "git@github.com:acme/core-repo.git",
      },
    ]);

    renderProjectConfigDialog();

    expect(screen.getByText("git@github.com:acme/core-repo.git")).toBeTruthy();
    expect(screen.getByText("core-repo")).toBeTruthy();
    expect(screen.queryByDisplayValue("git@github.com:acme/core-repo.git")).toBeNull();
    expect(screen.queryByDisplayValue("core-repo")).toBeNull();
    expect(screen.getByRole("button", { name: "project.config.sections.scripts" })).toBeTruthy();
  });

  it("offers generation when a project prefix is missing", () => {
    seedWorkspaces([]);
    seedProjects([{ id: "repo-1", name: "Core Repo", taskPrefix: null }]);

    renderProjectConfigDialog();

    expect(screen.getByRole("button", { name: "project.config.generateTaskPrefix" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copy Task Prefix" })).toBeNull();
  });

  it("offers copying an existing immutable task prefix", () => {
    seedWorkspaces([]);
    seedProjects([{ id: "repo-1", name: "Core Repo", taskPrefix: "CORE" }]);

    renderProjectConfigDialog();

    expect(screen.getByText("CORE")).toBeTruthy();
    expect(screen.getByRole("button", { name: "project.config.copyTaskPrefix" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "project.config.generateTaskPrefix" })).toBeNull();
  });

  it("announces clipboard errors", async () => {
    seedWorkspaces([]);
    seedProjects([{ id: "repo-1", name: "Core Repo", taskPrefix: "CORE" }]);
    mocked.copyProjectTaskPrefix.mockRejectedValueOnce(new Error("Clipboard unavailable"));

    renderProjectConfigDialog();
    fireEvent.click(screen.getByRole("button", { name: "project.config.copyTaskPrefix" }));

    await waitFor(() => expect(mocked.copyProjectTaskPrefix).toHaveBeenCalledWith("repo-1"));
    expect(screen.getByRole("alert").textContent).toContain("Clipboard unavailable");
  });

  it("labels the context toggle generically", () => {
    seedWorkspaces([]);
    seedProjects([
      {
        id: "repo-1",
        name: "Core Repo",
        localPath: "/Users/test/core-repo",
        repoKey: "core-repo",
        repoUrl: "git@github.com:acme/core-repo.git",
      },
    ]);

    renderProjectConfigDialog();

    expect(screen.getByText("project.config.context")).toBeTruthy();
    expect(screen.getByLabelText("project.config.contextHelp")).toBeTruthy();
    expect(screen.queryByText("Private context hook")).toBeNull();
  });

  it("hides scripts for a folder workspace", () => {
    seedWorkspaces([
      {
        id: "folder-1",
        projectId: "local-folder",
        name: "My Folder",
        sourceBranch: "",
        branch: "",
        kind: "folder",
      },
    ]);
    seedProjects([
      {
        id: "folder-1",
        name: "My Folder",
      },
    ]);

    renderProjectConfigDialog("folder-1");

    expect(screen.queryByRole("button", { name: "project.config.sections.scripts" })).toBeNull();
  });

  it("keeps focus while editing a quick command name", () => {
    seedWorkspaces([]);
    seedProjects([
      {
        id: "repo-1",
        name: "Core Repo",
        localPath: "/Users/test/core-repo",
        repoKey: "core-repo",
        repoUrl: "git@github.com:acme/core-repo.git",
      },
    ]);

    renderProjectConfigDialog();

    fireEvent.click(screen.getByRole("button", { name: "project.config.sections.quickCommands" }));
    fireEvent.click(screen.getByRole("button", { name: "project.config.addCommand" }));

    const nameInput = screen.getByPlaceholderText("project.config.commandName") as HTMLInputElement;
    nameInput.focus();

    fireEvent.change(nameInput, { target: { value: "a" } });

    const updatedNameInput = screen.getByDisplayValue("a") as HTMLInputElement;
    expect(updatedNameInput).toBe(nameInput);
    expect(updatedNameInput).toBe(document.activeElement);

    fireEvent.change(updatedNameInput, { target: { value: "ab" } });

    const finalNameInput = screen.getByDisplayValue("ab") as HTMLInputElement;
    expect(finalNameInput).toBe(nameInput);
    expect(finalNameInput).toBe(document.activeElement);
  });
});
