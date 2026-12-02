import { Box, Button } from "@mui/material";
import { PaneLoadingBar } from "@renderer/ui/common/PaneLoadingBar";
import { CommitComparison } from "@renderer/ui/git/CommitComparison";
import { useTranslation } from "react-i18next";
import { LuEye } from "react-icons/lu";
import { ProjectGitChangesList } from "../project-git-changes/ProjectGitChangesList";
import { useChangesTabActions } from "./useChangesTabActions";
import { useChangesTabState } from "./useChangesTabState";

/** Renders change-related right pane content for comparison scope and file lists. */
export function ChangesTabView() {
  const { t } = useTranslation();
  const {
    selectedWorkspaceWorktreePath,
    selectedWorkspaceSourceBranch,
    isRepoChangesLoading,
    isCommitComparisonLoading,
    selectedComparison,
    selectedWorkspaceId,
    repoCommitComparison,
    visibleChanges,
    isCommitChangesMode,
    refreshChanges,
    selectUncommitted,
    selectAll,
    selectCommit,
  } = useChangesTabState();
  const { trackPaths, revertPaths, unstagePaths, selectCommitChangedFile, selectWorkspaceFile, viewAllDiffs } =
    useChangesTabActions({
      selectedWorkspaceId,
      selectedWorkspaceWorktreePath,
      refreshChanges,
    });

  const allFiles = visibleChanges.flatMap((section) => section.files);
  const hasFiles = allFiles.length > 0;

  const handleViewAllDiffs = () => {
    if (!hasFiles) return;
    const commitHash =
      selectedComparison !== "uncommitted" && selectedComparison !== "all" ? selectedComparison : undefined;
    const targetBranch = selectedComparison === "all" ? selectedWorkspaceSourceBranch : undefined;
    void viewAllDiffs(allFiles, isCommitChangesMode, commitHash, targetBranch);
  };

  return (
    <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {isRepoChangesLoading ? (
        <PaneLoadingBar testId="changes-tab-loading-progress" />
      ) : (
        <>
          <Box
            sx={{
              minWidth: 0,
              px: 1.5,
              pt: 1,
              pb: 1,
            }}
          >
            <CommitComparison
              comparison={repoCommitComparison}
              targetBranch={selectedWorkspaceSourceBranch ?? ""}
              selectedComparison={selectedComparison}
              onSelectUncommitted={selectUncommitted}
              onSelectAll={selectAll}
              onSelectCommit={selectCommit}
              isTargetBranchLoading={isCommitComparisonLoading}
            />
          </Box>

          {hasFiles && (
            <Box sx={{ px: 1.5, pb: 0.5 }}>
              <Button
                size="small"
                startIcon={<LuEye size={14} />}
                onClick={handleViewAllDiffs}
                variant="text"
                sx={{ fontSize: 12, minWidth: 0, px: 1 }}
              >
                View all diffs
              </Button>
            </Box>
          )}
          <ProjectGitChangesList
            sections={visibleChanges}
            worktreePath={selectedWorkspaceWorktreePath ?? undefined}
            readOnly={isCommitChangesMode}
            onStage={(paths) => void trackPaths(paths)}
            onUnstage={(paths) => void unstagePaths(paths)}
            onRevert={(paths) => void revertPaths(paths)}
            onSelectFile={async (file) => {
              if (isCommitChangesMode) {
                const commitHashForSelection =
                  selectedComparison !== "uncommitted" && selectedComparison !== "all" ? selectedComparison : undefined;
                const targetBranchForAllSelection =
                  selectedComparison === "all" ? selectedWorkspaceSourceBranch : undefined;
                await selectCommitChangedFile(file.path, commitHashForSelection, targetBranchForAllSelection);
                return;
              }

              await selectWorkspaceFile(file);
            }}
          />
        </>
      )}
    </Box>
  );
}
