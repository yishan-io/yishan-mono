import { type ReactNode, createContext, useContext } from "react";

/** What a view placed in the workspace shell can read and do about the side panes; App provides it. */
export type WorkspacePaneVisibilityValue = {
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  onToggleLeftPane?: () => void;
  onToggleRightPane?: () => void;
  showLeftPane?: () => void;
  showRightPane?: () => void;
};

const WorkspacePaneVisibilityContext = createContext<WorkspacePaneVisibilityValue>({
  leftCollapsed: false,
  rightCollapsed: false,
  onToggleLeftPane: undefined,
  onToggleRightPane: undefined,
  showLeftPane: undefined,
  showRightPane: undefined,
});

/**
 * Shares workspace pane visibility and toggle controls with nested workspace views.
 */
export function WorkspacePaneVisibilityProvider({
  value,
  children,
}: {
  value: WorkspacePaneVisibilityValue;
  children: ReactNode;
}) {
  return <WorkspacePaneVisibilityContext.Provider value={value}>{children}</WorkspacePaneVisibilityContext.Provider>;
}

/**
 * Reads workspace pane visibility state and actions from context.
 */
export function useWorkspacePaneVisibilityContext(): WorkspacePaneVisibilityValue {
  return useContext(WorkspacePaneVisibilityContext);
}
