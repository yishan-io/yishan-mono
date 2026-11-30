import { afterEach, describe, expect, it } from "vitest";
import { localTaskStore } from "./localTaskStore";

const initialState = localTaskStore.getState();

afterEach(() => localTaskStore.setState(initialState, true));

describe("localTaskStore", () => {
  it("tracks the selected workspace task", () => {
    expect(localTaskStore.getState().selectedWorkspaceTaskId).toBeNull();
    localTaskStore.getState().selectWorkspaceTask("task-2");
    expect(localTaskStore.getState().selectedWorkspaceTaskId).toBe("task-2");
  });

  it("keeps the Task Hub search text in memory", () => {
    localTaskStore.getState().setHubSearchQuery("desktop");
    expect(localTaskStore.getState().hubSearchQuery).toBe("desktop");
  });
});
