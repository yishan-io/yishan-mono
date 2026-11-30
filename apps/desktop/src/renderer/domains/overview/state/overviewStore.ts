import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { OverviewTimeRange } from "../daemon/overviewDaemonTypes";

/** The Overview filters. The data itself lives in react-query (queries/). */
type OverviewStoreState = {
  timeRange: OverviewTimeRange;
  selectedProjectId: string | undefined;
  setTimeRange: (range: OverviewTimeRange) => void;
  setSelectedProjectId: (projectId: string | undefined) => void;
};

export const overviewStore = create<OverviewStoreState>()(
  immer((set) => ({
    timeRange: "7d",
    selectedProjectId: undefined,
    setTimeRange: (timeRange) => {
      set((state) => {
        state.timeRange = timeRange;
      });
    },
    setSelectedProjectId: (selectedProjectId) => {
      set((state) => {
        state.selectedProjectId = selectedProjectId;
      });
    },
  })),
);
