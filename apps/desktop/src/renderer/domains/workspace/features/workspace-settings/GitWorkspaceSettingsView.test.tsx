// @vitest-environment jsdom

import { workspacePreference } from "@renderer/domains/preferences";
import { cachedPreference, seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workspaceSelectionStore } from "../../state/workspaceSelectionStore";
import { GitWorkspaceSettingsView } from "./GitWorkspaceSettingsView";

const mocked = vi.hoisted(() => ({
  getGitAuthorName: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "git.authorName": mocked.getGitAuthorName,
    "preferences.set": ({ value }) => ({ found: true, value }),
  });
});

describe("GitWorkspaceSettingsView", () => {
  beforeEach(() => {
    seedPreference(workspacePreference);
    seedWorkspaces([
      {
        id: "workspace-1",
        name: "Workspace One",
        sourceBranch: "main",
        branch: "main",
        localPath: "/tmp/worktrees-1",
      },
      {
        id: "workspace-author-1",
        projectId: "repo-1",
        name: "Workspace Author One",
        sourceBranch: "main",
        branch: "main",
        localPath: "/tmp/repo-1",
      },
    ]);
    workspaceSelectionStore.setState({ activeProjectId: "repo-1" });
    seedProjects([
      {
        id: "repo-1",
        name: "Repo One",
        localPath: "/tmp/repo-1",
        repoKey: "repo-1",
      },
    ]);
    mocked.getGitAuthorName.mockResolvedValue("Alice Chen");
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("keeps default prefix settings when no edits are made", () => {
    renderWithQueryClient(<GitWorkspaceSettingsView />);
    expect(cachedPreference(workspacePreference)?.prefixMode).toBe("none");
    expect(cachedPreference(workspacePreference)?.customPrefix).toBe("");
  });

  it("updates prefix mode when selection changes", async () => {
    renderWithQueryClient(<GitWorkspaceSettingsView />);

    fireEvent.mouseDown(screen.getByLabelText("settings.git.workspace.prefixModeLabel"));
    fireEvent.click(await screen.findByRole("option", { name: "settings.git.workspace.prefix.user" }));

    expect(cachedPreference(workspacePreference)?.prefixMode).toBe("user");
  });

  it("updates custom prefix when input changes", async () => {
    renderWithQueryClient(<GitWorkspaceSettingsView />);

    fireEvent.mouseDown(screen.getByLabelText("settings.git.workspace.prefixModeLabel"));
    fireEvent.click(await screen.findByRole("option", { name: "settings.git.workspace.prefix.custom" }));
    fireEvent.change(await screen.findByLabelText("settings.git.workspace.customPrefixLabel"), {
      target: { value: "Team Core" },
    });

    expect(cachedPreference(workspacePreference)?.customPrefix).toBe("Team Core");
  });

  it("shows custom prefix input only when prefix mode is custom", async () => {
    renderWithQueryClient(<GitWorkspaceSettingsView />);

    expect(screen.queryByLabelText("settings.git.workspace.customPrefixLabel")).toBeNull();

    fireEvent.mouseDown(screen.getByLabelText("settings.git.workspace.prefixModeLabel"));
    fireEvent.click(await screen.findByRole("option", { name: "settings.git.workspace.prefix.custom" }));

    expect(await screen.findByLabelText("settings.git.workspace.customPrefixLabel")).toBeTruthy();
  });

  it("renders preview for default prefix settings", async () => {
    renderWithQueryClient(<GitWorkspaceSettingsView />);

    await waitFor(() => {
      expect(screen.getByText("dev-123-settings-polish")).toBeTruthy();
    });
  });

  it("renders preview with git author when user prefix is selected", async () => {
    renderWithQueryClient(<GitWorkspaceSettingsView />);

    fireEvent.mouseDown(screen.getByLabelText("settings.git.workspace.prefixModeLabel"));
    fireEvent.click(await screen.findByRole("option", { name: "settings.git.workspace.prefix.user" }));

    await waitFor(() => {
      expect(screen.getByText("alice-chen/dev-123-settings-polish")).toBeTruthy();
    });
  });

  it("does not render type prefix option", async () => {
    renderWithQueryClient(<GitWorkspaceSettingsView />);

    fireEvent.mouseDown(screen.getByLabelText("settings.git.workspace.prefixModeLabel"));

    expect(screen.queryByRole("option", { name: "settings.git.workspace.prefix.type" })).toBeNull();
  });
});
