import { projectDefaultBranch, supportsGitFeatures, useProject } from "@renderer/domains/workspace";
import { useWorkspace, workspaceSelectionStore } from "@renderer/domains/workspace";
import { isFolderWorkspace } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import type { CommitComparisonSelection } from "@renderer/ui/git/CommitComparison";
import type { GitCommit, GitCommitComparison, GitCommitFile } from "@shared/contracts/generated/daemon";
import { isWorkspaceNotFoundError } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type GitChangeSections,
  createEmptyGitChangeSections,
  normalizeGitChangePath,
  processGitChangeSections,
  toGitChangeKind,
} from "../../changes/gitChangeSections";
import type { GitChangeKind } from "../../changes/gitChangeSections";
import { listGitChanges } from "../../commands/gitCommands";
import { gitProjectionStore } from "../../state/gitProjectionStore";
import type { ChangesSection } from "../changes-list/changesSection";
import {
  buildAllCommitChangesSection,
  buildCommitChangesSection,
  createEmptyRepoCommitComparison,
} from "./changesTabPaths";

const GIT_CHANGES_REFRESH_RETRY_MS = 5_000;
const MAX_GIT_CHANGES_REFRESH_RETRIES = 3;

export function useChangesTabState() {
  const { t } = useTranslation();
  const [repoChangesBySection, setGitChangeSections] = useState<GitChangeSections>(createEmptyGitChangeSections);
  const [repoCommitComparison, setRepoCommitComparison] = useState<GitCommitComparison>(
    createEmptyRepoCommitComparison,
  );
  const [isRepoChangesLoading, setIsRepoChangesLoading] = useState(false);
  const [isCommitComparisonLoading, setIsCommitComparisonLoading] = useState(false);
  const [selectedComparison, setSelectedComparison] = useState<CommitComparisonSelection>("uncommitted");
  const commitComparisonRequestIdRef = useRef(0);
  const repoChangesLoadRequestIdRef = useRef(0);
  const pendingWorkspaceSwitchLoadPathRef = useRef<string | null>(null);
  const retryRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const consecutiveRefreshRetriesRef = useRef(0);
  const loadedWorkspaceRequestKeyRef = useRef<string | null>(null);
  // Selected workspace/project context: the workspace selection + entity stores
  // (replaces the former app/selectors hook; Domains plan D10).
  const selectedWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const selectedWorkspace = useWorkspace(selectedWorkspaceId);
  const selectedProject = useProject(selectedWorkspace?.projectId);
  const selectedWorkspaceWorktreePath = selectedWorkspace?.localPath;
  const hasActiveWorkspace = selectedWorkspace?.state === undefined || selectedWorkspace.state === "active";
  const selectedWorkspaceSourceBranch = useMemo(() => {
    // Folder workspaces and non-git projects have no branches: no source
    // branch means the commit comparison path never fires daemon git RPCs
    // from this mounted tab.
    if (isFolderWorkspace(selectedWorkspace) || !supportsGitFeatures(selectedProject?.sourceType)) {
      return "";
    }
    const raw =
      selectedWorkspace?.sourceBranch?.trim() ||
      (selectedProject ? projectDefaultBranch(selectedProject).trim() : "") ||
      "main";
    return raw.includes("/") ? raw : `origin/${raw}`;
  }, [selectedWorkspace, selectedProject]);
  const workspaceGitRefreshVersion = gitProjectionStore((state) => {
    if (!(selectedWorkspaceWorktreePath ?? "")) {
      return 0;
    }
    return state.gitRefreshVersionByWorktreePath?.[selectedWorkspaceWorktreePath ?? ""] ?? 0;
  });
  const selectedWorkspaceRequestKey = `${selectedWorkspaceId}:${selectedWorkspaceWorktreePath ?? ""}:${selectedWorkspaceSourceBranch}:${hasActiveWorkspace}`;
  const selectedWorkspaceRequestKeyRef = useRef(selectedWorkspaceRequestKey);
  selectedWorkspaceRequestKeyRef.current = selectedWorkspaceRequestKey;

  const loadCommitComparison = useCallback(
    async (targetBranch: string, showProgress = false, canApply: () => boolean = () => true) => {
      if (!canApply()) {
        return;
      }
      if (!selectedWorkspaceWorktreePath || !targetBranch) {
        setRepoCommitComparison(createEmptyRepoCommitComparison());
        if (showProgress) {
          setIsCommitComparisonLoading(false);
        }
        return;
      }
      if (showProgress) {
        setIsCommitComparisonLoading(true);
      }
      const requestId = commitComparisonRequestIdRef.current + 1;
      commitComparisonRequestIdRef.current = requestId;
      try {
        const commitComparison = await daemonClient.call("git.commitsToTarget", {
          workspaceId: selectedWorkspaceId,
          targetBranch,
        });
        if (commitComparisonRequestIdRef.current === requestId && canApply()) {
          setRepoCommitComparison(commitComparison);
        }
      } catch (error) {
        if (commitComparisonRequestIdRef.current === requestId && canApply()) {
          setRepoCommitComparison(createEmptyRepoCommitComparison());
          console.error("Failed to load workspace commit comparison", error);
        }
      } finally {
        if (showProgress && commitComparisonRequestIdRef.current === requestId && canApply()) {
          setIsCommitComparisonLoading(false);
        }
      }
    },
    [selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  const refreshChangesRef = useRef<() => Promise<void>>(async () => {});

  const refreshChanges = useCallback(async () => {
    // A fresh attempt supersedes any pending retry.
    if (retryRefreshTimerRef.current) {
      clearTimeout(retryRefreshTimerRef.current);
      retryRefreshTimerRef.current = null;
    }
    const requestId = repoChangesLoadRequestIdRef.current + 1;
    repoChangesLoadRequestIdRef.current = requestId;
    const shouldShowLoadingForRequest =
      Boolean(selectedWorkspaceWorktreePath) &&
      pendingWorkspaceSwitchLoadPathRef.current === selectedWorkspaceWorktreePath;
    const isCurrentRequest = () =>
      repoChangesLoadRequestIdRef.current === requestId &&
      selectedWorkspaceRequestKeyRef.current === selectedWorkspaceRequestKey;

    if (!selectedWorkspaceWorktreePath || !hasActiveWorkspace) {
      setGitChangeSections(createEmptyGitChangeSections());
      setRepoCommitComparison(createEmptyRepoCommitComparison());
      if (repoChangesLoadRequestIdRef.current === requestId) {
        pendingWorkspaceSwitchLoadPathRef.current = null;
        setIsRepoChangesLoading(false);
      }
      return;
    }

    try {
      const response = await listGitChanges({ workspaceId: selectedWorkspaceId });
      if (!isCurrentRequest()) {
        return;
      }
      loadedWorkspaceRequestKeyRef.current = selectedWorkspaceRequestKey;
      consecutiveRefreshRetriesRef.current = 0;
      setGitChangeSections(processGitChangeSections(response));
      if (shouldShowLoadingForRequest && isCurrentRequest()) {
        pendingWorkspaceSwitchLoadPathRef.current = null;
        setIsRepoChangesLoading(false);
      }
      if (!selectedWorkspaceSourceBranch) {
        setRepoCommitComparison(createEmptyRepoCommitComparison());
        return;
      }
      await loadCommitComparison(selectedWorkspaceSourceBranch, false, isCurrentRequest);
    } catch (error) {
      if (!isCurrentRequest()) {
        return;
      }
      // Transient git failures (for example index.lock while an agent runs git
      // operations) must not wipe the previously loaded list. Preserve it when
      // the workspace did not change; only clear when the workspace switched so
      // another workspace's files never leak in. Schedule a bounded retry so a
      // refresh that raced a busy git index self-heals.
      if (loadedWorkspaceRequestKeyRef.current !== selectedWorkspaceRequestKey) {
        setGitChangeSections(createEmptyGitChangeSections());
        setRepoCommitComparison(createEmptyRepoCommitComparison());
      }
      if (shouldShowLoadingForRequest && isCurrentRequest()) {
        pendingWorkspaceSwitchLoadPathRef.current = null;
        setIsRepoChangesLoading(false);
      }
      if (!isWorkspaceNotFoundError(error)) {
        console.error("Failed to load workspace git changes", error);
        if (consecutiveRefreshRetriesRef.current < MAX_GIT_CHANGES_REFRESH_RETRIES) {
          consecutiveRefreshRetriesRef.current += 1;
          if (retryRefreshTimerRef.current) {
            clearTimeout(retryRefreshTimerRef.current);
          }
          retryRefreshTimerRef.current = setTimeout(() => {
            retryRefreshTimerRef.current = null;
            void refreshChangesRef.current();
          }, GIT_CHANGES_REFRESH_RETRY_MS);
        }
      }
    }
  }, [
    loadCommitComparison,
    hasActiveWorkspace,
    selectedWorkspaceId,
    selectedWorkspaceRequestKey,
    selectedWorkspaceSourceBranch,
    selectedWorkspaceWorktreePath,
  ]);
  refreshChangesRef.current = refreshChanges;

  useEffect(() => {
    if (!selectedWorkspaceWorktreePath || !hasActiveWorkspace) {
      pendingWorkspaceSwitchLoadPathRef.current = null;
      setIsRepoChangesLoading(false);
      return;
    }
    if (retryRefreshTimerRef.current) {
      clearTimeout(retryRefreshTimerRef.current);
      retryRefreshTimerRef.current = null;
    }
    pendingWorkspaceSwitchLoadPathRef.current = selectedWorkspaceWorktreePath;
    consecutiveRefreshRetriesRef.current = 0;
    setIsRepoChangesLoading(true);
  }, [hasActiveWorkspace, selectedWorkspaceWorktreePath]);

  useEffect(() => {
    void selectedWorkspaceSourceBranch;
    setSelectedComparison("uncommitted");
  }, [selectedWorkspaceSourceBranch]);

  useEffect(() => {
    if (
      selectedComparison !== "uncommitted" &&
      selectedComparison !== "all" &&
      !repoCommitComparison.commits.some((commit) => commit.hash === selectedComparison)
    ) {
      setSelectedComparison("uncommitted");
    }
  }, [repoCommitComparison.commits, selectedComparison]);

  useEffect(() => {
    if (!selectedWorkspaceWorktreePath || !hasActiveWorkspace) {
      return;
    }
    void workspaceGitRefreshVersion;
    let cancelled = false;
    let inFlight = false;
    let queued = false;

    const refreshNow = async () => {
      if (cancelled || inFlight) {
        queued = true;
        return;
      }
      inFlight = true;
      try {
        await refreshChanges();
      } finally {
        inFlight = false;
        if (queued) {
          queued = false;
          void refreshNow();
        }
      }
    };

    void refreshNow();
    return () => {
      cancelled = true;
    };
  }, [hasActiveWorkspace, refreshChanges, selectedWorkspaceWorktreePath, workspaceGitRefreshVersion]);

  useEffect(() => {
    return () => {
      if (retryRefreshTimerRef.current) {
        clearTimeout(retryRefreshTimerRef.current);
        retryRefreshTimerRef.current = null;
      }
    };
  }, []);

  const repoChanges: ChangesSection[] = useMemo(
    () => [
      { id: "staged", label: t("files.git.staged"), files: repoChangesBySection.staged },
      { id: "unstaged", label: t("files.git.unstaged"), files: repoChangesBySection.unstaged },
      { id: "untracked", label: t("files.git.untracked"), files: repoChangesBySection.untracked },
    ],
    [repoChangesBySection.staged, repoChangesBySection.unstaged, repoChangesBySection.untracked, t],
  );

  const selectedCommit = useMemo(
    () => repoCommitComparison.commits.find((commit) => commit.hash === selectedComparison) ?? null,
    [repoCommitComparison.commits, selectedComparison],
  );

  const mergedAllChangedFiles = useMemo(() => {
    const seen = new Map<string, GitCommitFile>();
    for (const f of repoCommitComparison.allChangedFiles) {
      const norm = normalizeGitChangePath(f.path);
      if (norm) seen.set(norm, { ...f, path: norm });
    }
    for (const section of [
      repoChangesBySection.staged,
      repoChangesBySection.unstaged,
      repoChangesBySection.untracked,
    ]) {
      for (const file of section) {
        const norm = normalizeGitChangePath(file.path);
        if (norm && !seen.has(norm)) {
          seen.set(norm, { path: norm, status: "M" });
        }
      }
    }
    return [...seen.values()];
  }, [
    repoCommitComparison.allChangedFiles,
    repoChangesBySection.staged,
    repoChangesBySection.unstaged,
    repoChangesBySection.untracked,
  ]);

  const mergedComparison = useMemo<GitCommitComparison>(
    () => ({ ...repoCommitComparison, allChangedFiles: mergedAllChangedFiles }),
    [repoCommitComparison, mergedAllChangedFiles],
  );

  const uncommittedKindByPath = useMemo(() => {
    const kindByPath = new Map<string, GitChangeKind>();
    for (const section of [
      { id: "staged", files: repoChangesBySection.staged },
      { id: "unstaged", files: repoChangesBySection.unstaged },
      { id: "untracked", files: repoChangesBySection.untracked },
    ] as const) {
      for (const file of section.files) {
        const normalizedPath = normalizeGitChangePath(file.path);
        if (!normalizedPath) {
          continue;
        }
        kindByPath.set(normalizedPath, section.id === "untracked" ? "untracked" : toGitChangeKind(file.kind));
      }
    }
    return kindByPath;
  }, [repoChangesBySection.staged, repoChangesBySection.unstaged, repoChangesBySection.untracked]);

  const visibleChanges = useMemo(() => {
    if (selectedComparison === "uncommitted") {
      return repoChanges;
    }
    if (selectedComparison === "all") {
      return [buildAllCommitChangesSection(mergedAllChangedFiles, uncommittedKindByPath, t)];
    }
    if (selectedCommit) {
      return [buildCommitChangesSection(selectedCommit, t)];
    }
    return repoChanges;
  }, [repoChanges, mergedAllChangedFiles, selectedCommit, selectedComparison, t, uncommittedKindByPath]);

  const isCommitChangesMode = selectedComparison !== "uncommitted";

  return {
    selectedWorkspaceId,
    selectedWorkspaceWorktreePath,
    selectedWorkspaceSourceBranch,
    isRepoChangesLoading,
    isCommitComparisonLoading,
    selectedComparison,
    repoCommitComparison: mergedComparison,
    visibleChanges,
    isCommitChangesMode,
    refreshChanges,
    selectUncommitted: () => setSelectedComparison("uncommitted"),
    selectAll: () => setSelectedComparison("all"),
    selectCommit: (commit: GitCommit) => {
      setSelectedComparison((previous) => (previous === commit.hash ? "uncommitted" : commit.hash));
    },
  };
}
