import { useQuery } from "@tanstack/react-query";
import type { GitCommit, WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { createEmptyGitChangeSections, getWorkspaceTargetBranch, hasGit } from "@yishan-io/core/git";
import { useMemo } from "react";

import { type ChangeFilter, type ChangeList, buildChangeList, uncommittedFiles } from "@/changes/changeList";
import { commitsQueryOptions } from "@/changes/queries";
import { useConnectionStore } from "@/state/connectionStore";
import { changeListQueryOptions } from "@/workspaces/queries";

const NO_SECTIONS = createEmptyGitChangeSections();
const NO_COMMITS: GitCommit[] = [];

/** What the changes sheet lists for a filter, with the branch's commits (newest first) and the counts its chips show. */
export function useChangeList(
  nodeId: string,
  workspace: WorkspaceRecord,
  filter: ChangeFilter,
): ChangeList & {
  commits: GitCommit[];
  targetBranch: string;
  uncommittedCount: number;
  isLoading: boolean;
  error: unknown;
} {
  const isConnected = useConnectionStore((state) => state.connectionState === "connected");
  const enabled = isConnected && hasGit(workspace);
  const targetBranch = getWorkspaceTargetBranch(workspace);
  const changes = useQuery({ ...changeListQueryOptions(nodeId, workspace.id), enabled });
  const commits = useQuery({
    ...commitsQueryOptions(nodeId, workspace.id, targetBranch),
    enabled: enabled && targetBranch !== "",
  });

  const sections = changes.data ?? NO_SECTIONS;
  const list = useMemo(
    () => buildChangeList(filter, sections, commits.data?.allChangedFiles ?? [], targetBranch),
    [filter, sections, commits.data, targetBranch],
  );
  const uncommittedCount = useMemo(() => uncommittedFiles(sections).length, [sections]);

  return {
    ...list,
    commits: commits.data?.commits ?? NO_COMMITS,
    targetBranch,
    uncommittedCount,
    isLoading: changes.isLoading || (targetBranch !== "" && commits.isLoading),
    error: changes.error ?? commits.error,
  };
}
