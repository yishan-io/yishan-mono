import { Box } from "@mui/material";
import { SidePanesProvider } from "@renderer/app/contracts/sidePanes";
import { useAllWorkspacesGitSync, useSelectedWorkspaceGitSync } from "@renderer/domains/git";
import {
  useGitLocalProjectPromotion,
  useIsProjectsLoaded,
  useProjects,
  useReportActiveWorkspace,
  workspaceSelectionStore,
} from "@renderer/domains/workspace";
import { OnboardingView } from "../onboarding/OnboardingView";
import { PanesLayout } from "./PanesLayout";
import { useWorkspaceShortcuts } from "./shortcuts/useWorkspaceShortcuts";
import { useLoadWorkspaces } from "./useLoadWorkspaces";
import { useMenuActions } from "./useMenuActions";
import { useSidePaneState } from "./useSidePaneState";

/** The workspace page of a signed-in user: loads the workspaces, then shows the panes, or onboarding without projects. */
export function WorkspaceShell() {
  const sidePanes = useSidePaneState(workspaceSelectionStore((state) => state.activeWorkspaceId));
  const isProjectsLoaded = useIsProjectsLoaded();
  const hasProjects = useProjects().length > 0;

  useAllWorkspacesGitSync();
  useGitLocalProjectPromotion();
  useMenuActions(sidePanes);
  useWorkspaceShortcuts(sidePanes);
  useLoadWorkspaces();
  useSelectedWorkspaceGitSync();
  useReportActiveWorkspace();

  if (!isProjectsLoaded) return null;

  return (
    <SidePanesProvider value={sidePanes}>
      {hasProjects ? (
        <PanesLayout />
      ) : (
        <Box sx={{ height: "100%" }}>
          <OnboardingView />
        </Box>
      )}
    </SidePanesProvider>
  );
}
