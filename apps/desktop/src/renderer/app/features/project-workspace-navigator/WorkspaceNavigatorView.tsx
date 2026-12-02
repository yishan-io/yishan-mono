import { Box } from "@mui/material";
import { closeWorkspace, workspaceSelectionStore } from "@renderer/domains/workspace";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useRef } from "react";
import { appHotkeys } from "../../../shortcuts/appHotkeys";
import { NavigatorOverlays } from "./NavigatorOverlays";
import { useMarkFocusedWorkspaceNotificationsRead } from "./useMarkFocusedWorkspaceNotificationsRead";
import { useTreeRows } from "./useTreeRows";
import { useWorkspaceNavigatorFoldState } from "./useWorkspaceNavigatorFoldState";
import { WorkspaceTree } from "./workspace-tree/WorkspaceTree";

/**
 * Cross-Domain workspace navigator: renders project rows and nested workspace
 * rows with per-project fold controls, composed from Domain public APIs.
 *
 * Owned by the App (desktop7 Phase 24); Project keeps its list rules and
 * state, Workspace keeps workspace lifecycle and presentation.
 */
export function WorkspaceNavigatorView() {
  const selectedWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const listRef = useRef<HTMLDivElement | null>(null);
  const { foldedProjectIds, setProjectFolded } = useWorkspaceNavigatorFoldState();
  const rows = useTreeRows(foldedProjectIds);

  // Closes the selected workspace only while focus is in the list, so the key means "this one".
  useHotkey(
    appHotkeys["close-selected-workspace"],
    () => void closeWorkspace(workspaceSelectionStore.getState().activeWorkspaceId),
    { target: listRef, ignoreInputs: true, enabled: Boolean(selectedWorkspaceId) },
  );

  useMarkFocusedWorkspaceNotificationsRead(selectedWorkspaceId);

  return (
    <>
      <Box ref={listRef} data-testid="repo-workspace-list" sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <WorkspaceTree rows={rows} onFold={setProjectFolded} />
      </Box>
      <NavigatorOverlays />
    </>
  );
}
