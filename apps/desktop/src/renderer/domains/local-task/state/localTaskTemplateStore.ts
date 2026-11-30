import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { LocalTaskTemplate } from "../localTaskTypes";

/** The daemon always includes this immutable template as its first template. */
export const DEFAULT_LOCAL_TASK_TEMPLATE: LocalTaskTemplate = {
  id: "default",
  name: "Standard task",
  content: `## Goal


## Context


## Scope


## Acceptance Criteria

- 

## Notes

`,
};

/**
 * The template picked in the create-task dialog; never persisted. The
 * templates themselves are server data (queries/localTaskQueries.ts).
 */
type LocalTaskTemplateStoreState = {
  selectedTemplateId: string;
  setSelectedTemplateId: (id: string) => void;
};

export const localTaskTemplateStore = create<LocalTaskTemplateStoreState>()(
  immer((set) => ({
    selectedTemplateId: "",
    setSelectedTemplateId: (selectedTemplateId) => {
      set((state) => {
        state.selectedTemplateId = selectedTemplateId;
      });
    },
  })),
);
