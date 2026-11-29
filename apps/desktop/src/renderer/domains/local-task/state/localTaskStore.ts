import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { LocalTask, LocalTaskTagCatalogEntry, LocalTaskTagRef } from "../localTaskTypes";
import type { LocalTaskStoreState } from "./localTaskStoreState";

export type { LocalTaskStoreState } from "./localTaskStoreState";

/** Stores Local Task entities, projections, context, links, and operation state. */
export const localTaskStore = create<LocalTaskStoreState>()(
  immer((set, get) => {
    let hubRequestGeneration = 0;
    let workspaceRequestGeneration = 0;
    let linkCandidateRequestGeneration = 0;

    const writeTaskEntity = (state: LocalTaskStoreState, task: LocalTask) => {
      state.taskById[task.id] = task;
    };

    const reconcileTaskTagRefs = (
      task: LocalTask,
      removedTagId: string,
      renamedTag?: LocalTaskTagCatalogEntry,
    ): LocalTask => {
      let hasChanged = false;
      const tagRefs: LocalTaskTagRef[] = [];
      const tagIds = new Set<string>();
      for (const tagRef of task.tagRefs) {
        if (!renamedTag && tagRef.id === removedTagId) {
          hasChanged = true;
          continue;
        }
        const reconciledTagRef =
          renamedTag && (tagRef.id === removedTagId || tagRef.id === renamedTag.id)
            ? { id: renamedTag.id, name: renamedTag.name }
            : tagRef;
        if (tagIds.has(reconciledTagRef.id)) {
          hasChanged = true;
          continue;
        }
        if (reconciledTagRef !== tagRef) hasChanged = true;
        tagIds.add(reconciledTagRef.id);
        tagRefs.push(reconciledTagRef);
      }
      return hasChanged ? { ...task, tagRefs } : task;
    };

    const reconcileCachedTaskTagRefs = (
      state: LocalTaskStoreState,
      removedTagId: string,
      renamedTag?: LocalTaskTagCatalogEntry,
    ) => {
      for (const task of Object.values(state.taskById)) {
        const reconciledTask = reconcileTaskTagRefs(task, removedTagId, renamedTag);
        if (reconciledTask !== task) writeTaskEntity(state, reconciledTask);
      }
      state.hubTasks = state.hubTasks.map((task) => reconcileTaskTagRefs(task, removedTagId, renamedTag));
      state.workspaceTasks = state.workspaceTasks.map((task) => reconcileTaskTagRefs(task, removedTagId, renamedTag));
      state.linkCandidateTasks = state.linkCandidateTasks.map((task) =>
        reconcileTaskTagRefs(task, removedTagId, renamedTag),
      );
    };

    return {
      taskById: {},
      hubTasks: [],
      hubProjectDisplayById: {},
      hubFilters: {},
      hubSearchQuery: "",
      hubLoadState: "idle",
      hubError: null,
      selectedWorkspaceId: null,
      selectedWorkspaceTaskId: null,
      workspaceTasks: [],
      workspaceLinks: [],
      workspaceLoadState: "idle",
      workspaceError: null,
      linkCandidateWorkspaceId: null,
      linkCandidateTasks: [],
      linkCandidateLoadState: "idle",
      linkCandidateError: null,
      pendingMutationCount: 0,
      isMutationLoading: false,
      mutationError: null,
      setHubFilters: (hubFilters) => set({ hubFilters }),
      reconcileHubTagFilter: (removedTagId, survivingTagId) => {
        set((state) => {
          if (!state.hubFilters.tagIds?.includes(removedTagId)) return;
          const tagIds = state.hubFilters.tagIds.flatMap((tagId) => {
            if (tagId !== removedTagId) return [tagId];
            return survivingTagId ? [survivingTagId] : [];
          });
          state.hubFilters.tagIds = [...new Set(tagIds)];
        });
      },
      setHubSearchQuery: (hubSearchQuery) => set({ hubSearchQuery }),
      reconcileTaskTagRefs: (removedTagId, renamedTag) => {
        set((state) => reconcileCachedTaskTagRefs(state, removedTagId, renamedTag));
      },
      beginHubLoad: () => {
        const requestId = ++hubRequestGeneration;
        set({ hubLoadState: "loading", hubError: null });
        return requestId;
      },
      setHubResults: (requestId, hubTasks, hubProjectDisplayById) => {
        if (requestId !== hubRequestGeneration) return;
        set((state) => {
          state.hubTasks = hubTasks;
          state.hubProjectDisplayById = hubProjectDisplayById;
          state.hubLoadState = "loaded";
          state.hubError = null;
          for (const task of hubTasks) writeTaskEntity(state, task);
        });
      },
      setHubError: (requestId, hubError) => {
        if (requestId === hubRequestGeneration) set({ hubLoadState: "error", hubError });
      },
      beginWorkspaceLoad: (workspaceId) => {
        const requestId = ++workspaceRequestGeneration;
        set((state) => {
          if (state.selectedWorkspaceId !== workspaceId) {
            state.workspaceTasks = [];
            state.selectedWorkspaceTaskId = null;
            state.workspaceLinks = [];
          }
          state.selectedWorkspaceId = workspaceId;
          state.workspaceLoadState = "loading";
          state.workspaceError = null;
        });
        return requestId;
      },
      clearSelectedWorkspace: () => {
        workspaceRequestGeneration += 1;
        set({
          selectedWorkspaceId: null,
          selectedWorkspaceTaskId: null,
          workspaceTasks: [],
          workspaceLinks: [],
          workspaceLoadState: "idle",
          workspaceError: null,
        });
      },
      setWorkspaceData: (requestId, workspaceId, workspaceTasks, workspaceLinks) => {
        if (requestId !== workspaceRequestGeneration) return;
        set((state) => {
          if (state.selectedWorkspaceId !== workspaceId) return;
          const linkedTaskIds = new Set(workspaceLinks.map((link) => link.localTaskId));
          if (!state.selectedWorkspaceTaskId || !linkedTaskIds.has(state.selectedWorkspaceTaskId)) {
            state.selectedWorkspaceTaskId = workspaceLinks[0]?.localTaskId ?? null;
          }
          state.workspaceTasks = workspaceTasks;
          state.workspaceLinks = workspaceLinks;
          state.workspaceLoadState = "loaded";
          state.workspaceError = null;
          for (const task of workspaceTasks) writeTaskEntity(state, task);
        });
      },
      selectWorkspaceTask: (selectedWorkspaceTaskId) => set({ selectedWorkspaceTaskId }),
      setWorkspaceError: (requestId, workspaceId, workspaceError) => {
        if (requestId !== workspaceRequestGeneration) return;
        set((state) => {
          if (state.selectedWorkspaceId !== workspaceId) return;
          state.workspaceLoadState = "error";
          state.workspaceError = workspaceError;
        });
      },
      beginLinkCandidateLoad: (workspaceId) => {
        const requestId = ++linkCandidateRequestGeneration;
        set((state) => {
          if (state.linkCandidateWorkspaceId !== workspaceId) state.linkCandidateTasks = [];
          state.linkCandidateWorkspaceId = workspaceId;
          state.linkCandidateLoadState = "loading";
          state.linkCandidateError = null;
        });
        return requestId;
      },
      setLinkCandidates: (requestId, workspaceId, linkCandidateTasks) => {
        if (requestId !== linkCandidateRequestGeneration) return;
        set((state) => {
          if (state.linkCandidateWorkspaceId !== workspaceId) return;
          state.linkCandidateTasks = linkCandidateTasks;
          state.linkCandidateLoadState = "loaded";
          state.linkCandidateError = null;
          for (const task of linkCandidateTasks) writeTaskEntity(state, task);
        });
      },
      setLinkCandidateError: (requestId, workspaceId, linkCandidateError) => {
        if (requestId !== linkCandidateRequestGeneration) return;
        set((state) => {
          if (state.linkCandidateWorkspaceId !== workspaceId) return;
          state.linkCandidateLoadState = "error";
          state.linkCandidateError = linkCandidateError;
        });
      },
      beginMutation: () => {
        set((state) => {
          if (state.pendingMutationCount === 0) state.mutationError = null;
          state.pendingMutationCount += 1;
          state.isMutationLoading = true;
        });
      },
      finishMutation: (error) => {
        set((state) => {
          state.pendingMutationCount = Math.max(0, state.pendingMutationCount - 1);
          state.isMutationLoading = state.pendingMutationCount > 0;
          if (error !== undefined) state.mutationError = error;
        });
      },
      upsertTaskEntity: (task) => {
        set((state) => writeTaskEntity(state, task));
      },
      invalidateTaskListProjections: () => {
        const currentState = get();
        const workspaceId =
          currentState.workspaceLoadState === "loading" && currentState.workspaceTasks.length === 0
            ? currentState.selectedWorkspaceId
            : null;
        const linkCandidateWorkspaceId =
          currentState.linkCandidateLoadState === "loading" && currentState.linkCandidateTasks.length === 0
            ? currentState.linkCandidateWorkspaceId
            : null;
        hubRequestGeneration += 1;
        workspaceRequestGeneration += 1;
        linkCandidateRequestGeneration += 1;
        set((state) => {
          if (state.hubLoadState === "loading" && state.hubTasks.length > 0) state.hubLoadState = "loaded";
          if (state.workspaceLoadState === "loading" && state.workspaceTasks.length > 0)
            state.workspaceLoadState = "loaded";
          if (state.linkCandidateLoadState === "loading" && state.linkCandidateTasks.length > 0)
            state.linkCandidateLoadState = "loaded";
        });
        return { workspaceId, linkCandidateWorkspaceId };
      },
      reconcileTaskStatus: (task) => {
        set((state) => {
          writeTaskEntity(state, task);

          const matchesHubStatusFilter =
            !state.hubFilters.status?.length || state.hubFilters.status.includes(task.status);
          state.hubTasks = state.hubTasks.flatMap((hubTask) => {
            if (hubTask.id !== task.id) return [hubTask];
            return matchesHubStatusFilter ? [task] : [];
          });

          state.workspaceTasks = state.workspaceTasks.map((workspaceTask) =>
            workspaceTask.id === task.id ? task : workspaceTask,
          );
          state.linkCandidateTasks = state.linkCandidateTasks.map((candidateTask) =>
            candidateTask.id === task.id ? task : candidateTask,
          );
        });
      },
    };
  }),
);
