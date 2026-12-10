import { Box } from "@mui/material";
import { SidePanesProvider } from "@renderer/app/contracts/sidePanes";
import {
  useIsProjectsLoaded,
  useProjects,
  useReportActiveWorkspace,
  workspaceStore,
} from "@renderer/domains/workspace";
import { FirstRunView } from "../onboarding/FirstRunView";
import { PanesLayout } from "./PanesLayout";
import { StartupView } from "./StartupView";
import { useWorkspaceShortcuts } from "./shortcuts/useWorkspaceShortcuts";
import { useLoadWorkspaces } from "./useLoadWorkspaces";
import { useMenuActions } from "./useMenuActions";
import { useSidePaneState } from "./useSidePaneState";

/**
 * The workspace page: loads the workspaces, showing the start meanwhile, then shows the panes, or the first-run
 * steps (tool setup, first project) without projects.
 */
export function WorkspaceShell() {
  const sidePanes = useSidePaneState(workspaceStore((state) => state.activeWorkspaceId));
  const isProjectsLoaded = useIsProjectsLoaded();
  const hasProjects = useProjects().length > 0;

  useMenuActions(sidePanes);
  useWorkspaceShortcuts(sidePanes);
  const load = useLoadWorkspaces();
  useReportActiveWorkspace();

  if (!isProjectsLoaded) return <StartupView error={load.error} onRetry={load.retry} />;

  return (
    <SidePanesProvider value={sidePanes}>
      {hasProjects ? (
        <PanesLayout />
      ) : (
        <Box sx={{ height: "100%" }}>
          <FirstRunView />
        </Box>
      )}
    </SidePanesProvider>
  );
}
