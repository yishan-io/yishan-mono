import { useWorkspace } from "@renderer/domains/workspace";
import { useQuery } from "@tanstack/react-query";
import { changeQueries, hasGit } from "../../queries/changeQueries";
import { type GitChangeKind, type GitChangeSections, dedupeGitChangeFiles } from "../../queries/changeSections";

type ChangeKind = Exclude<GitChangeKind, "untracked">;

const NO_CHANGES: Record<string, ChangeKind> = {};

function selectKinds({ unstaged, staged, untracked }: GitChangeSections): Record<string, ChangeKind> {
  const files = dedupeGitChangeFiles([...unstaged, ...staged, ...untracked]);
  return Object.fromEntries(files.map(({ path, kind }) => [path, kind === "untracked" ? "added" : kind]));
}

/** How each changed file of a workspace's working tree changed, by path. */
export function useChangeKinds(workspaceId: string): Record<string, ChangeKind> {
  const enabled = hasGit(useWorkspace(workspaceId));
  const { data } = useQuery({ ...changeQueries.list(workspaceId), enabled, select: selectKinds });
  return (enabled && data) || NO_CHANGES;
}
