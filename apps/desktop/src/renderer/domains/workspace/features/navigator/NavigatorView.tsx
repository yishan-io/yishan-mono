import { Box } from "@mui/material";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useRef } from "react";
import { appHotkeys } from "../../../../shortcuts/appHotkeys";
import { closeWorkspace } from "../../commands/workspaceCloseCommand";
import { workspaceSelectionStore } from "../../state/workspaceSelectionStore";
import { useFoldedProjects } from "./folding/useFoldedProjects";
import { NavigatorPopups, type RenderGitInfo } from "./popups/NavigatorPopups";
import { NavigatorTree } from "./tree/NavigatorTree";
import { useTreeRows } from "./tree/useTreeRows";

/** The projects and their workspaces: pick, reorder, fold, and act on them. */
export function NavigatorView({ renderGitInfo }: { renderGitInfo: RenderGitInfo }) {
  const selectedWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const listRef = useRef<HTMLDivElement | null>(null);
  const { foldedProjectIds, setProjectFolded } = useFoldedProjects();
  const rows = useTreeRows(foldedProjectIds);

  // Closes the selected workspace only while focus is in the list, so the key means "this one".
  useHotkey(
    appHotkeys["close-selected-workspace"],
    () => void closeWorkspace(workspaceSelectionStore.getState().activeWorkspaceId),
    { target: listRef, ignoreInputs: true, enabled: Boolean(selectedWorkspaceId) },
  );

  return (
    <>
      <Box ref={listRef} data-testid="repo-workspace-list" sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <NavigatorTree rows={rows} onFold={setProjectFolded} />
      </Box>
      <NavigatorPopups renderGitInfo={renderGitInfo} />
    </>
  );
}
