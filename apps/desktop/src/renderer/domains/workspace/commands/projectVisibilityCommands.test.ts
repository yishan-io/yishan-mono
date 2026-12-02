import { sessionStore } from "@renderer/domains/session";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getProjects, getVisibleProjectIds } from "../state/projectLookups";
import { projectStore } from "../state/projectStore";
import { setVisibleProjectIds } from "./projectVisibilityCommands";

const daemon = vi.hoisted(() => ({ updateProject: vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => ({ "project.update": daemon.updateProject }));
});

const initialProjectState = projectStore.getState();
const initialSessionState = sessionStore.getState();

beforeEach(() => {
  sessionStore.setState({ selectedOrganizationId: "org-1" });
  seedProjects(
    [
      { id: "a", name: "A", hidden: false },
      { id: "b", name: "B", hidden: false },
      { id: "c", name: "C", hidden: true },
    ],
    { visibleProjectIds: ["a", "b"] },
  );
  daemon.updateProject.mockResolvedValue({});
});

afterEach(() => {
  projectStore.setState(initialProjectState, true);
  sessionStore.setState(initialSessionState, true);
  vi.clearAllMocks();
});

describe("setVisibleProjectIds", () => {
  it("writes hidden only for the projects whose visibility changes", async () => {
    await setVisibleProjectIds((current) => [...current.filter((id) => id !== "b"), "c"]);

    expect(getVisibleProjectIds()).toEqual(["a", "c"]);
    expect(daemon.updateProject.mock.calls).toEqual([
      [{ organizationId: "org-1", projectId: "b", hidden: true }],
      [{ organizationId: "org-1", projectId: "c", hidden: false }],
    ]);
  });

  it("restores the previous visibility when a write fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    daemon.updateProject.mockRejectedValueOnce(new Error("offline"));

    await setVisibleProjectIds(["a"]);

    expect(getVisibleProjectIds()).toEqual(["a", "b"]);
    expect(getProjects().find((project) => project.id === "b")?.hidden).toBe(false);
  });

  it("does nothing without a selected organization", async () => {
    sessionStore.setState({ selectedOrganizationId: undefined });

    await setVisibleProjectIds(["a"]);

    expect(daemon.updateProject).not.toHaveBeenCalled();
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    expect(getVisibleProjectIds()).toEqual(["a", "b"]);
  });
});
