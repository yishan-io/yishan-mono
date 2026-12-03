// @vitest-environment jsdom

import { buildProject, seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { buildWorkspace, seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { initI18n } from "@renderer/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getProjects, useProject } from "../../state/projectLookups";
import { projectStore } from "../../state/projectStore";
import { ProjectConfigDialogView } from "./ProjectConfigDialogView";
import { useConfigDraft } from "./useConfigDraft";

const mocked = vi.hoisted(() => ({
  updateProjectConfig: vi.fn(),
  openLocalFolderDialog: vi.fn(),
}));

// Isolate command and host I/O; render the real form, hooks and sections.
vi.mock("@renderer/transport/host/bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/bridge")>()),
  getDesktopHostBridge: () => ({
    window: {
      pickFolder: (input?: { startingFolder?: unknown }) => mocked.openLocalFolderDialog(input?.startingFolder),
    },
  }),
}));

vi.mock("../../commands/updateProjectConfig", () => ({ updateProjectConfig: mocked.updateProjectConfig }));
vi.mock("../../commands/projectTaskPrefix", () => ({
  ensureProjectTaskPrefix: vi.fn(),
  copyProjectTaskPrefix: vi.fn(),
}));

const initialProjects = projectStore.getState();

function setProject(localPath = "/tmp/current") {
  seedProjects([{ id: "project-1", name: "Core", localPath }]);
}

/** Passes the seeded project on, as the navigator does. */
function LiveDialog({ onClose }: { onClose: () => void }) {
  const project = useProject("project-1");
  return project ? <ProjectConfigDialogView project={project} onClose={onClose} /> : null;
}

function renderDialog() {
  const onClose = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <LiveDialog onClose={onClose} />
    </QueryClientProvider>,
  );
  return { ...view, onClose, queryClient };
}

beforeAll(async () => {
  await initI18n();
});

beforeEach(() => {
  vi.resetAllMocks();
  seedWorkspaces([]);
  setProject();
  mocked.updateProjectConfig.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  projectStore.setState(initialProjects, true);
});

describe("Project config sessions", () => {
  it("shows the project path and picks another one", async () => {
    mocked.openLocalFolderDialog.mockResolvedValueOnce("/tmp/chosen");
    renderDialog();
    const localPath = screen.getByRole("textbox", { name: "Local path" });
    await waitFor(() => expect(localPath.getAttribute("value")).toBe("/tmp/current"));
    fireEvent.click(screen.getByRole("button", { name: "Choose local folder" }));
    await waitFor(() => expect(mocked.openLocalFolderDialog).toHaveBeenCalledWith("/tmp/current"));
    await waitFor(() => expect(localPath.getAttribute("value")).toBe("/tmp/chosen"));
  });

  it("initializes the local path from the primary workspace", () => {
    const project = buildProject({
      id: "project-1",
      workspaces: [
        buildWorkspace({ id: "managed", kind: "worktree", localPath: "/tmp/feature" }),
        buildWorkspace({ id: "primary", kind: "primary", localPath: "/tmp/checkout" }),
      ],
    });
    const { result } = renderHook(() => useConfigDraft(project));
    expect(result.current[0].localPath).toBe("/tmp/checkout");
  });

  it("keeps a missing project path empty", () => {
    const { result } = renderHook(() => useConfigDraft(buildProject({ id: "project-1" })));
    expect(result.current[0].localPath).toBe("");
  });

  it("keeps a pending save attached across draft and store refreshes and shows its rejection", async () => {
    let rejectSave: (reason: Error) => void = () => {};
    mocked.updateProjectConfig.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectSave = reject;
        }),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { onClose } = renderDialog();
    const localPath = await screen.findByRole("textbox", { name: "Local path" });
    await waitFor(() => expect(localPath.getAttribute("value")).toBe("/tmp/current"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(localPath.hasAttribute("disabled")).toBe(true));
    act(() => setProject("/tmp/refreshed"));
    await waitFor(() => expect(localPath.hasAttribute("disabled")).toBe(true));
    expect(screen.getByRole("button", { name: "Cancel" }).hasAttribute("disabled")).toBe(true);
    rejectSave(new Error("Refresh save rejected"));
    expect((await screen.findByRole("alert")).textContent).toContain("Refresh save rejected");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("preserves an edited path when task-prefix generation refreshes the project", async () => {
    renderDialog();
    const localPath = await screen.findByRole("textbox", { name: "Local path" });
    await waitFor(() => expect(localPath.getAttribute("value")).toBe("/tmp/current"));
    fireEvent.change(localPath, { target: { value: "/tmp/unsaved" } });
    act(() => {
      seedProjects(getProjects().map((project) => ({ ...project, taskPrefix: "CORE" })));
    });
    await waitFor(() => expect(screen.getByText("CORE")).toBeTruthy());
    expect(localPath.getAttribute("value")).toBe("/tmp/unsaved");
  });
});
