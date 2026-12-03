import { Box, Button } from "@mui/material";
import { showToast } from "@renderer/toast/toastStore";
import { PaneLoadingBar } from "@renderer/ui/common/PaneLoadingBar";
import { CommitComparison } from "@renderer/ui/git/CommitComparison";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { LuEye } from "react-icons/lu";
import { revertPaths, stagePaths, unstagePaths } from "../../mutations/changeMutations";
import { openDiff, openFilesDiff } from "../../openDiff";
import { ChangesList } from "./ChangesList";
import { useChangesTab } from "./useChangesTab";

/** The selected workspace's changes: the working tree's, its branch's or one commit's. */
export function ChangesTabView() {
  const { t } = useTranslation();
  const tab = useChangesTab();
  const { workspaceId, sections, source, error } = tab;
  const files = sections.flatMap((section) => section.files);

  useEffect(() => {
    if (!error) return;
    console.error("Failed to load workspace git changes", error);
    showToast({ severity: "error", title: t("files.git.loadChangesFailed"), message: getErrorMessage(error) });
  }, [error, t]);

  const change = (run: typeof stagePaths) => (paths: string[]) => {
    run(workspaceId, paths).catch((cause: unknown) => {
      console.error("Failed to change git paths", cause);
      showToast({ severity: "error", title: t("files.git.changePathsFailed"), message: getErrorMessage(cause) });
    });
  };

  return (
    <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {tab.isLoading ? (
        <PaneLoadingBar testId="changes-tab-loading-progress" />
      ) : (
        <>
          <Box sx={{ minWidth: 0, px: 1.5, py: 1 }}>
            <CommitComparison
              comparison={tab.commits}
              targetBranch={tab.targetBranch}
              selectedComparison={tab.comparison}
              onSelectUncommitted={() => tab.select("uncommitted")}
              onSelectAll={() => tab.select("all")}
              onSelectCommit={(commit) => tab.select(commit.hash)}
            />
          </Box>

          {files.length > 0 && (
            <Box sx={{ px: 1.5, pb: 0.5 }}>
              <Button
                size="small"
                startIcon={<LuEye size={14} />}
                onClick={() => void openFilesDiff({ workspaceId, files, source })}
                variant="text"
                sx={{ fontSize: 12, minWidth: 0, px: 1 }}
              >
                {t("files.git.viewAllDiffs")}
              </Button>
            </Box>
          )}
          <ChangesList
            sections={sections}
            worktreePath={tab.worktreePath}
            readOnly={tab.comparison !== "uncommitted"}
            onStage={change(stagePaths)}
            onUnstage={change(unstagePaths)}
            onRevert={change(revertPaths)}
            onSelectFile={({ path }) => void openDiff({ workspaceId, path, source })}
          />
        </>
      )}
    </Box>
  );
}
