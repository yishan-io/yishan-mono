import { afterEach, describe, expect, it } from "vitest";
import type { LocalTask, LocalTaskWorkspaceLink } from "../localTaskTypes";
import { localTaskStore } from "./localTaskStore";

const initialState = localTaskStore.getState();
const task: LocalTask = {
  id: "task-1",
  key: "TASK-1",
  projectId: null,
  title: "Task",
  description: "",
  status: "progressing",
  priority: "medium",
  createdAt: "created",
  updatedAt: "updated",
  completedAt: null,
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [],
};
const link: LocalTaskWorkspaceLink = {
  id: "link-1",
  localTaskId: "task-1",
  workspaceId: "workspace-1",
  status: "progressing",
  linkedAt: "linked",
  unlinkedAt: null,
};

afterEach(() => localTaskStore.setState(initialState, true));

describe("localTaskStore", () => {
  it("tracks the selected workspace task and defaults details to the first daemon-ordered link", () => {
    const relatedTask = { ...task, id: "task-2", title: "Second" };
    const relatedLink = { ...link, id: "link-2", localTaskId: "task-2" };
    const requestId = localTaskStore.getState().beginWorkspaceLoad("workspace-1");
    localTaskStore.getState().setWorkspaceData(requestId, "workspace-1", [task, relatedTask], [link, relatedLink]);

    expect(localTaskStore.getState().selectedWorkspaceTaskId).toBe("task-1");
    localTaskStore.getState().selectWorkspaceTask("task-2");
    expect(localTaskStore.getState().selectedWorkspaceTaskId).toBe("task-2");
  });

  it("mutates hub filters, results, and progressing-task count without I/O", () => {
    const actions = localTaskStore.getState();
    actions.setHubFilters({ status: ["new"], priority: "high" });
    actions.setHubSearchQuery("desktop");
    const requestId = actions.beginHubLoad();
    const projectDisplayById = {
      "project-1": { id: "project-1", name: "Daemon Project", icon: "rocket", color: "#3B82F6" },
    };
    actions.setHubResults(requestId, [task], projectDisplayById);

    expect(localTaskStore.getState()).toMatchObject({
      hubFilters: { status: ["new"], priority: "high" },
      hubSearchQuery: "desktop",
      hubTasks: [task],
      hubProjectDisplayById: projectDisplayById,
      hubLoadState: "loaded",
      hubError: null,
    });
  });

  it("reconciles hub tag ID filters after tag merges and deletions", () => {
    const actions = localTaskStore.getState();
    actions.setHubFilters({ tagIds: ["tag-source", "tag-other", "tag-target", "tag-source"] });

    actions.reconcileHubTagFilter("tag-source", "tag-target");
    expect(localTaskStore.getState().hubFilters).toEqual({ tagIds: ["tag-target", "tag-other"] });

    actions.reconcileHubTagFilter("tag-target");
    expect(localTaskStore.getState().hubFilters).toEqual({ tagIds: ["tag-other"] });
  });

  it("retains refresh data on errors and stores selected-workspace relationships", () => {
    let requestId = localTaskStore.getState().beginHubLoad();
    localTaskStore.getState().setHubResults(requestId, [task], {});
    requestId = localTaskStore.getState().beginHubLoad();
    localTaskStore.getState().setHubError(requestId, "offline");
    requestId = localTaskStore.getState().beginWorkspaceLoad("workspace-1");
    localTaskStore.getState().setWorkspaceData(requestId, "workspace-1", [task], [link]);

    const state = localTaskStore.getState();
    expect(state.hubTasks).toEqual([task]);
    expect(state.hubLoadState).toBe("error");
    expect(state.selectedWorkspaceId).toBe("workspace-1");
    expect(state.workspaceTasks).toEqual([task]);
    expect(state.workspaceLinks).toEqual([link]);
  });

  it("upserts a detail entity without changing list projections", () => {
    let requestId = localTaskStore.getState().beginHubLoad();
    localTaskStore.getState().setHubResults(requestId, [task], {});
    requestId = localTaskStore.getState().beginWorkspaceLoad("workspace-1");
    localTaskStore.getState().setWorkspaceData(requestId, "workspace-1", [task], [link]);

    localTaskStore.getState().upsertTaskEntity({ ...task, status: "done", title: "Done" });

    expect(localTaskStore.getState().taskById["task-1"]).toMatchObject({ title: "Done", status: "done" });
    expect(localTaskStore.getState().hubTasks).toEqual([task]);
    expect(localTaskStore.getState().workspaceTasks).toEqual([task]);
  });
});
