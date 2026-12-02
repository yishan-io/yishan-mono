import { Box } from "@mui/material";
import { closeWorkspace, workspaceSelectionStore } from "@renderer/domains/workspace";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useRef } from "react";
import { appHotkeys } from "../../../shortcuts/appHotkeys";
import { NavigatorOverlays } from "./NavigatorOverlays";
import { NavigatorTree } from "./tree/NavigatorTree";
import { useFoldState } from "./useFoldState";
import { useMarkFocusedRead } from "./useMarkFocusedRead";
import { useTreeRows } from "./useTreeRows";

/**
 * Cross-Domain workspace navigator: renders project rows and nested workspace
 * rows with per-project fold controls, composed from Domain public APIs.
 *
 * Owned by the App (desktop7 Phase 24); Project keeps its list rules and
 * state, Workspace keeps workspace lifecycle and presentation.
 */
export function NavigatorView() {
  const selectedWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const listRef = useRef<HTMLDivElement | null>(null);
  const { foldedProjectIds, setProjectFolded } = useFoldState();
  const rows = useTreeRows(foldedProjectIds);

  // Closes the selected workspace only while focus is in the list, so the key means "this one".
  useHotkey(
    appHotkeys["close-selected-workspace"],
    () => void closeWorkspace(workspaceSelectionStore.getState().activeWorkspaceId),
    { target: listRef, ignoreInputs: true, enabled: Boolean(selectedWorkspaceId) },
  );

  useMarkFocusedRead(selectedWorkspaceId);

  return (
    <>
      <Box ref={listRef} data-testid="repo-workspace-list" sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <NavigatorTree rows={rows} onFold={setProjectFolded} />
      </Box>
      <NavigatorOverlays />
    </>
  );
}
