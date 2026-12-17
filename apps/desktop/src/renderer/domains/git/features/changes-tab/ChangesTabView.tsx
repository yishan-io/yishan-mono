import { Box } from "@mui/material";
import { showToast } from "@renderer/toast/toastStore";
import { PaneLoadingBar } from "@renderer/ui/common/PaneLoadingBar";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { revertPaths, stagePaths, unstagePaths } from "../../mutations/changeMutations";
import { ChangeScopeList } from "./ChangeScopeList";
import { ChangesList } from "./ChangesList";
import { ChangesToolbar } from "./ChangesToolbar";
import { type ChangesView, filterFiles } from "./changeRows";
import { openDiff, openFilesDiff } from "./openDiff";
import { useChangesTab } from "./useChangesTab";

/** The selected workspace's changes: the working tree's, its branch's or one commit's. */
export function ChangesTabView() {
  const { t } = useTranslation();
  const tab = useChangesTab();
  const { workspaceId, source, error } = tab;
  const [view, setView] = useState<ChangesView>("list");
  const [filter, setFilter] = useState("");
  const sections = useMemo(
    () => tab.sections.map((section) => ({ ...section, files: filterFiles(section.files, filter) })),
    [tab.sections, filter],
  );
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
          <ChangeScopeList
            comparison={tab.commits}
            targetBranch={tab.targetBranch}
            uncommittedCount={tab.uncommittedCount}
            selected={tab.comparison}
            onSelect={tab.select}
          />
          <ChangesToolbar
            files={files}
            view={view}
            filter={filter}
            onViewChange={setView}
            onFilterChange={setFilter}
            onViewAllDiffs={() => void openFilesDiff({ workspaceId, files, source })}
          />
          <ChangesList
            sections={sections}
            worktreePath={tab.worktreePath}
            readOnly={tab.comparison !== "uncommitted"}
            view={view}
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
