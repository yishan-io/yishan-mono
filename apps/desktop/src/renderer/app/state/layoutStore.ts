import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";

export const LAYOUT_STORE_STORAGE_KEY = "yishan-layout-store";
export const DEFAULT_LEFT_WIDTH = 320;
export const DEFAULT_RIGHT_WIDTH = 400;

/** Default right-pane panel id when no per-workspace preference has been set. */
const DEFAULT_RIGHT_PANE_TAB = "files";

/** Which overlay panel (if any) is shown in place of the main pane. */
export type OverlayPanel = "overview" | "tasks" | "scheduledJob";

export type LayoutStoreState = {
  // Persisted.
  leftWidth: number;
  rightWidth: number;
  isLeftPaneManuallyHidden: boolean;
  // Transient.
  overlayPanel: OverlayPanel | null;
  /** Selected right-pane panel id per workspace; read it with `selectRightPaneTab`. */
  rightPaneTabByWorkspaceId: Record<string, string>;
  /** Whether the right pane is manually hidden per workspace; read it with `selectIsRightPaneHidden`. */
  isRightPaneHiddenByWorkspaceId: Record<string, boolean>;

  setLeftPaneWidth: (width: number) => void;
  setRightPaneWidth: (width: number) => void;
  setIsLeftPaneManuallyHidden: (hidden: boolean) => void;
  setOverlayPanel: (panel: OverlayPanel | null) => void;
  setRightPaneTab: (workspaceId: string, tab: string) => void;
  setIsRightPaneHidden: (workspaceId: string, hidden: boolean) => void;
  /** Removes per-workspace right-pane state when a workspace closes. */
  removeRightPaneStateForWorkspace: (workspaceId: string) => void;
};

/** The right-pane panel selected for one workspace. */
export function selectRightPaneTab(
  state: Pick<LayoutStoreState, "rightPaneTabByWorkspaceId">,
  workspaceId: string,
): string {
  return state.rightPaneTabByWorkspaceId[workspaceId] ?? DEFAULT_RIGHT_PANE_TAB;
}

/** Whether the right pane of one workspace is hidden; it starts hidden. */
export function selectIsRightPaneHidden(
  state: Pick<LayoutStoreState, "isRightPaneHiddenByWorkspaceId">,
  workspaceId: string,
): boolean {
  return state.isRightPaneHiddenByWorkspaceId[workspaceId] ?? true;
}

/** The shell's layout: side pane widths and visibility, right-pane panels and the overlay panel. */
export const layoutStore = create<LayoutStoreState>()(
  persist(
    immer((set) => ({
      leftWidth: DEFAULT_LEFT_WIDTH,
      rightWidth: DEFAULT_RIGHT_WIDTH,
      isLeftPaneManuallyHidden: false,
      overlayPanel: null,
      rightPaneTabByWorkspaceId: {},
      isRightPaneHiddenByWorkspaceId: {},

      setLeftPaneWidth: (leftWidth) => {
        set({ leftWidth });
      },
      setRightPaneWidth: (rightWidth) => {
        set({ rightWidth });
      },
      setIsLeftPaneManuallyHidden: (isLeftPaneManuallyHidden) => {
        set({ isLeftPaneManuallyHidden });
      },
      setOverlayPanel: (overlayPanel) => {
        set({ overlayPanel });
      },
      setRightPaneTab: (workspaceId, tab) => {
        set((state) => {
          state.rightPaneTabByWorkspaceId[workspaceId] = tab;
        });
      },
      setIsRightPaneHidden: (workspaceId, hidden) => {
        set((state) => {
          state.isRightPaneHiddenByWorkspaceId[workspaceId] = hidden;
        });
      },
      removeRightPaneStateForWorkspace: (workspaceId) => {
        set((state) => {
          delete state.rightPaneTabByWorkspaceId[workspaceId];
          delete state.isRightPaneHiddenByWorkspaceId[workspaceId];
        });
      },
    })),
    {
      name: LAYOUT_STORE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        leftWidth: state.leftWidth,
        rightWidth: state.rightWidth,
        isLeftPaneManuallyHidden: state.isLeftPaneManuallyHidden,
      }),
    },
  ),
);
