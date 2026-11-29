import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { LocalTask, LocalTaskTagCatalogEntry, LocalTaskTagRef } from "../localTaskTypes";
import type { LocalTaskStoreState } from "./localTaskStoreState";

export type { LocalTaskStoreState } from "./localTaskStoreState";

/** Stores Local Task entities, projections, context, links, and operation state. */
export const localTaskStore = create<LocalTaskStoreState>()(
  immer((set) => {
    let hubRequestGeneration = 0;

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
    };

    return {
      taskById: {},
      hubTasks: [],
      hubProjectDisplayById: {},
      hubFilters: {},
      hubSearchQuery: "",
      hubLoadState: "idle",
      hubError: null,
      selectedWorkspaceTaskId: null,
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
      selectWorkspaceTask: (selectedWorkspaceTaskId) => set({ selectedWorkspaceTaskId }),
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
      reconcileTaskStatus: (task) => {
        set((state) => {
          writeTaskEntity(state, task);

          const matchesHubStatusFilter =
            !state.hubFilters.status?.length || state.hubFilters.status.includes(task.status);
          state.hubTasks = state.hubTasks.flatMap((hubTask) => {
            if (hubTask.id !== task.id) return [hubTask];
            return matchesHubStatusFilter ? [task] : [];
          });
        });
      },
    };
  }),
);
