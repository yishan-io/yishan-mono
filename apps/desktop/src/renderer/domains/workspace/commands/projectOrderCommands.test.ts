import { sessionStore } from "@renderer/domains/session";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getProjects, getVisibleProjectIds } from "../state/projectLookups";
import { projectStore } from "../state/projectStore";
import { moveProject } from "./projectOrderCommands";

const daemon = vi.hoisted(() => ({ saveProjectOrder: vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => ({ "project.reorder": daemon.saveProjectOrder }));
});

const initialProjectState = projectStore.getState();
const initialSessionState = sessionStore.getState();
const ids = () => getProjects().map((project) => project.id);

beforeEach(() => {
  sessionStore.setState({ selectedOrganizationId: "org-1" });
  seedProjects([
    { id: "a", name: "A" },
    { id: "hidden", name: "Hidden", hidden: true },
    { id: "b", name: "B" },
  ]);
  daemon.saveProjectOrder.mockResolvedValue(undefined);
});

afterEach(() => {
  projectStore.setState(initialProjectState, true);
  sessionStore.setState(initialSessionState, true);
  vi.clearAllMocks();
});

describe("moveProject", () => {
  it("reorders at once and stores the whole order, hidden projects included", async () => {
    await moveProject("b", "a", "before");

    expect(ids()).toEqual(["b", "a", "hidden"]);
    expect(getVisibleProjectIds()).toEqual(["b", "a"]);
    expect(daemon.saveProjectOrder).toHaveBeenCalledWith({ organizationId: "org-1", projectIds: ["b", "a", "hidden"] });
  });

  it("restores the previous order when the write fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    daemon.saveProjectOrder.mockRejectedValueOnce(new Error("offline"));

    await moveProject("b", "a", "before");

    expect(ids()).toEqual(["a", "hidden", "b"]);
  });
});
