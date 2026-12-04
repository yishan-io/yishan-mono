import { projectPrimaryWorkspace, useProject, useWorkspace, workspaceStore } from "@renderer/domains/workspace";
import type { CommitComparisonSelection } from "@renderer/ui/git/CommitComparison";
import { isWorkspaceNotFoundError } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { changeQueries, hasGit, toRemoteBranch } from "../../queries/changeQueries";
import { createEmptyGitChangeSections } from "../../queries/changeSections";
import type { DiffSource } from "../../state/diffSessionStore";
import type { ChangesSection } from "./changesSections";
import { buildAllChangesSection, buildCommitChangesSection, mergeUncommittedFiles } from "./commitSections";

const NO_SECTIONS = createEmptyGitChangeSections();
const NO_COMMITS = { currentBranch: "", targetBranch: "", allChangedFiles: [], commits: [] };

/** What the selected workspace changed, and which part of it is shown. */
export function useChangesTab() {
  const { t } = useTranslation();
  const workspaceId = workspaceStore((state) => state.activeWorkspaceId);
  const workspace = useWorkspace(workspaceId);
  const project = useProject(workspace?.projectId);
  const enabled = hasGit(workspace);
  const targetBranch =
    workspace?.kind === "folder"
      ? ""
      : toRemoteBranch(
          workspace?.sourceBranch?.trim() || (project && projectPrimaryWorkspace(project)?.branch) || "main",
        );

  const list = useQuery({ ...changeQueries.list(workspaceId), enabled });
  const commitsQuery = useQuery({ ...changeQueries.commits(workspaceId, targetBranch), enabled });
  const sections = (enabled && list.data) || NO_SECTIONS;
  const commits = (enabled && commitsQuery.data) || NO_COMMITS;

  // A selection belongs to the target branch it was made for, and a commit to the commits listed.
  const [selection, setSelection] = useState<{ targetBranch: string; value: CommitComparisonSelection }>();
  const selected = selection?.targetBranch === targetBranch ? selection.value : "uncommitted";
  const selectedCommit = commits.commits.find((commit) => commit.hash === selected);
  const comparison: CommitComparisonSelection = selected === "all" || selectedCommit ? selected : "uncommitted";

  const allChangedFiles = useMemo(
    () => mergeUncommittedFiles(commits.allChangedFiles, sections),
    [commits.allChangedFiles, sections],
  );
  const mergedCommits = useMemo(() => ({ ...commits, allChangedFiles }), [commits, allChangedFiles]);
  const shownSections: ChangesSection[] = useMemo(() => {
    if (selectedCommit) return [buildCommitChangesSection(selectedCommit, t)];
    if (comparison === "all") return [buildAllChangesSection(allChangedFiles, sections, t)];
    return [
      { id: "staged", label: t("files.git.staged"), files: sections.staged },
      { id: "unstaged", label: t("files.git.unstaged"), files: sections.unstaged },
      { id: "untracked", label: t("files.git.untracked"), files: sections.untracked },
    ];
  }, [selectedCommit, comparison, allChangedFiles, sections, t]);

  const source: DiffSource = selectedCommit
    ? { kind: "commit", commitHash: selectedCommit.hash }
    : comparison === "all"
      ? { kind: "branch", targetBranch }
      : { kind: "workspace" };

  return {
    workspaceId,
    worktreePath: workspace?.localPath || undefined,
    targetBranch,
    /** Reading for the first time; a try after a failure shows an empty list meanwhile. */
    isLoading: list.isLoading && list.failureCount === 0,
    error: list.error && !isWorkspaceNotFoundError(list.error) ? list.error : null,
    comparison,
    commits: mergedCommits,
    sections: shownSections,
    source,
    select: (value: CommitComparisonSelection) =>
      setSelection({ targetBranch, value: value === selectedCommit?.hash ? "uncommitted" : value }),
  };
}
