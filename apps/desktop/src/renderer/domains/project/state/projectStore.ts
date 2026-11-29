/**
 * Project store — owns project records + project preferences.
 *
 * Phase 3: project state leaves workspaceStore. This store is NOT a global
 * bucket: its actions mutate only the project slice (records + prefs). Cross-
 * owner effects (workspace removal, selection re-derivation, projection prune)
 * are decomposed at the command layer, never inside this store.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import type { ExternalAppId } from "../../../../shared/contracts/externalApps";
import type { ProjectRecord } from "../api/types";
import type { WorkspaceProjectRecord, WorkspaceStoreOrganizationPreference } from "../projectTypes";
import { DEFAULT_PROJECT_ICON_ID, PROJECT_COLOR_PRESETS, PROJECT_ICON_IDS } from "../ui/projectIconPresets";

/**
 * Random default icon/color assignment for new project records.
 *
 * State-transition machinery: `applyCreatedProjectState` must assign non-empty
 * avatar defaults, and `projectCommands.createProject` requests random ones
 * during backend creation. Both callers live in this Domain; the
 * policy sits beside the store transition that consumes it.
 */
export function pickRandomProjectIcon(): string {
  const iconId = PROJECT_ICON_IDS[Math.floor(Math.random() * PROJECT_ICON_IDS.length)];
  return iconId ?? DEFAULT_PROJECT_ICON_ID;
}

export function pickRandomProjectColor(): string {
  const preset = PROJECT_COLOR_PRESETS[Math.floor(Math.random() * PROJECT_COLOR_PRESETS.length)];
  return preset ?? "#1E66F5";
}

export type ProjectStoreState = {
  projects: WorkspaceProjectRecord[];
  isProjectsLoaded: boolean;
  displayProjectIds: string[];
  lastUsedExternalAppId?: ExternalAppId;
  organizationPreferencesById?: Record<string, WorkspaceStoreOrganizationPreference>;
  loadProjects: (
    organizationId: string,
    projects: WorkspaceProjectRecord[],
    displayProjectIds: string[],
    organizationPreferences: Record<string, WorkspaceStoreOrganizationPreference> | undefined,
    lastUsedExternalAppId: ExternalAppId | undefined,
  ) => void;
  createProject: (input: {
    name: string;
    source: "local" | "remote";
    path?: string;
    gitUrl?: string;
    backendProject: WorkspaceProjectRecord;
    organizationId: string;
  }) => void;
  deleteProject: (projectId: string) => void;
  updateProjectConfig: (projectId: string, config: RepoConfigUpdate) => void;
  applyProjectRecord: (project: ProjectRecord) => void;
  setProjectTaskPrefix: (projectId: string, taskPrefix: string) => void;
  /** Sets each listed project's hidden flag and recomputes the shown projects. */
  setProjectsHidden: (hiddenById: Record<string, boolean>) => void;
  /** Reorders the projects to projectIds; unlisted projects keep their place after them. */
  setProjectOrder: (projectIds: string[]) => void;
  setLastUsedExternalAppId: (organizationId: string, appId: ExternalAppId) => void;
};

/** Restores only the client preferences; project data and visibility come from the daemon. */
export function mergeProjectStorePersistence(persisted: unknown, current: ProjectStoreState): ProjectStoreState {
  const { lastUsedExternalAppId, organizationPreferencesById } = (persisted ?? {}) as Partial<ProjectStoreState>;
  return { ...current, lastUsedExternalAppId, organizationPreferencesById };
}

const initialProjectState = {
  projects: [],
  isProjectsLoaded: false,
  displayProjectIds: [],
  lastUsedExternalAppId: undefined,
  organizationPreferencesById: undefined,
};

type CreatedProjectInput = {
  name: string;
  organizationId: string;
  source: "local" | "remote";
  normalizedPath: string;
  normalizedGitUrl: string;
  resolvedPath: string;
  backendProject: WorkspaceProjectRecord;
};

type RepoConfigUpdate = Pick<
  WorkspaceProjectRecord,
  | "localPath"
  | "name"
  | "worktreePath"
  | "contextEnabled"
  | "icon"
  | "color"
  | "setupScript"
  | "postScript"
  | "commands"
>;

/** Normalizes one create-project input into trimmed path/gitUrl plus a resolved source path. */
function normalizeCreateRepoInput(input: {
  path?: string;
  gitUrl?: string;
  source: "local" | "remote";
}): { normalizedPath: string; normalizedGitUrl: string; resolvedPath: string } {
  const normalizedPath = input.path?.trim() ?? "";
  const normalizedGitUrl = input.gitUrl?.trim() ?? "";
  return {
    normalizedPath,
    normalizedGitUrl,
    resolvedPath: input.source === "local" ? normalizedPath : normalizedGitUrl || normalizedPath,
  };
}

/** Applies repo config updates to local state after save attempts. */
function applyUpdatedRepoConfigState(
  state: Pick<ProjectStoreState, "projects">,
  repoId: string,
  config: RepoConfigUpdate,
): void {
  const project = state.projects.find((project) => project.id === repoId);
  if (!project) {
    return;
  }

  if (config.localPath !== undefined && config.localPath !== null) {
    project.localPath = config.localPath;
    project.path = config.localPath;
  }
  project.name = config.name;
  project.worktreePath = config.worktreePath ?? project.worktreePath;
  project.contextEnabled = config.contextEnabled ?? project.contextEnabled;
  project.icon = config.icon ?? project.icon;
  project.color = config.color ?? project.color;
  project.setupScript = config.setupScript ?? project.setupScript;
  project.postScript = config.postScript ?? project.postScript;
  project.commands = config.commands ?? project.commands;
}

/** Project-slice create: appends the project + display id. Selection is set by the command layer. */
function applyCreatedProjectState(
  state: { projects: WorkspaceProjectRecord[]; displayProjectIds: string[] },
  input: CreatedProjectInput,
): void {
  const currentDisplayProjectIds = state.displayProjectIds;
  const nextRepoId = input.backendProject.id;
  const repoPath = (input.backendProject.localPath ?? input.resolvedPath).trim();
  const nextProject = {
    id: nextRepoId,
    organizationId: input.organizationId,
    key: input.backendProject.key ?? input.backendProject.repoKey ?? nextRepoId,
    name: input.name.trim(),
    path: repoPath,
    missing: false,
    gitUrl: input.backendProject.gitUrl ?? (input.source === "remote" ? input.normalizedGitUrl : ""),
    localPath: input.source === "local" ? repoPath : "",
    worktreePath: input.backendProject.worktreePath ?? (input.source === "local" ? repoPath : ""),
    contextEnabled: input.backendProject.contextEnabled ?? true,
    taskPrefix: input.backendProject.taskPrefix ?? null,
    defaultBranch: input.backendProject.defaultBranch ?? "",
    icon: input.backendProject.icon || pickRandomProjectIcon(),
    color: input.backendProject.color || pickRandomProjectColor(),
    setupScript: input.backendProject.setupScript ?? "",
    postScript: input.backendProject.postScript ?? "",
    commands: input.backendProject.commands ?? [],
    hidden: false,
    sourceType: input.backendProject.sourceType ?? (input.source === "local" ? "git-local" : "git"),
    repoProvider: input.backendProject.repoProvider ?? null,
    repoUrl: (input.backendProject.repoUrl ?? (input.source === "remote" ? input.normalizedGitUrl : "")) || null,
    repoKey: input.backendProject.repoKey ?? input.backendProject.key ?? nextRepoId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdByUserId: "",
  } satisfies WorkspaceProjectRecord;

  state.projects.push(nextProject);
  state.displayProjectIds = currentDisplayProjectIds.includes(nextRepoId)
    ? currentDisplayProjectIds
    : [...currentDisplayProjectIds, nextRepoId];
}

/** Project-slice delete: removes the project + its display-project id. */
function applyDeletedProjectState(
  state: { projects: WorkspaceProjectRecord[]; displayProjectIds: string[] },
  projectId: string,
): void {
  state.projects = state.projects.filter((project) => project.id !== projectId);
  state.displayProjectIds = state.displayProjectIds.filter((id) => id !== projectId);
}

export const projectStore = create<ProjectStoreState>()(
  persist(
    immer((set) => ({
      ...initialProjectState,
      loadProjects: (organizationId, projects, displayProjectIds, organizationPreferences, lastUsedExternalAppId) => {
        set((state) => {
          state.projects = projects;
          state.isProjectsLoaded = true;
          state.displayProjectIds = displayProjectIds;
          if (organizationId.trim()) {
            state.organizationPreferencesById = organizationPreferences;
          }
          state.lastUsedExternalAppId = lastUsedExternalAppId;
        });
      },
      createProject: ({ name, source, path, gitUrl, backendProject, organizationId }) => {
        const { normalizedPath, normalizedGitUrl, resolvedPath } = normalizeCreateRepoInput({
          path,
          gitUrl,
          source,
        });

        if (!name.trim() || !resolvedPath) {
          return;
        }

        if (!backendProject?.id) {
          return;
        }

        set((state) => {
          applyCreatedProjectState(state, {
            name,
            source,
            normalizedPath,
            normalizedGitUrl,
            resolvedPath,
            backendProject,
            organizationId,
          });
        });
      },
      deleteProject: (projectId) => {
        if (!projectId) {
          return;
        }

        set((state) => {
          applyDeletedProjectState(state, projectId);
        });
      },
      updateProjectConfig: (projectId, config) => {
        set((state) => {
          applyUpdatedRepoConfigState(state, projectId, config);
        });
      },
      applyProjectRecord: (project) => {
        set((state) => {
          const existingProject = state.projects.find((candidate) => candidate.id === project.id);
          if (!existingProject) {
            return;
          }
          existingProject.name = project.name;
          existingProject.sourceType = project.sourceType;
          existingProject.repoProvider = project.repoProvider;
          existingProject.repoUrl = project.repoUrl;
          existingProject.gitUrl = project.repoUrl ?? "";
          existingProject.repoKey = project.repoKey;
          existingProject.key = project.repoKey ?? existingProject.key;
          existingProject.icon = project.icon;
          existingProject.color = project.color;
          existingProject.setupScript = project.setupScript;
          existingProject.postScript = project.postScript;
          existingProject.commands = project.commands ?? [];
          existingProject.contextEnabled = project.contextEnabled;
          existingProject.taskPrefix = project.taskPrefix;
          existingProject.organizationId = project.organizationId;
          existingProject.createdAt = project.createdAt;
          existingProject.updatedAt = project.updatedAt;
          existingProject.createdByUserId = project.createdByUserId;
        });
      },
      setProjectTaskPrefix: (projectId, taskPrefix) => {
        set((state) => {
          const project = state.projects.find((candidate) => candidate.id === projectId);
          if (project) {
            project.taskPrefix = taskPrefix;
          }
        });
      },
      setProjectsHidden: (hiddenById) => {
        set((state) => {
          for (const project of state.projects) {
            const hidden = hiddenById[project.id];
            if (hidden !== undefined) project.hidden = hidden;
          }
          state.displayProjectIds = state.projects.filter((project) => !project.hidden).map((project) => project.id);
        });
      },
      setProjectOrder: (projectIds) => {
        set((state) => {
          const rank = new Map(projectIds.map((id, index) => [id, index]));
          state.projects.sort(
            (a, b) => (rank.get(a.id) ?? Number.POSITIVE_INFINITY) - (rank.get(b.id) ?? Number.POSITIVE_INFINITY),
          );
          state.displayProjectIds = state.projects.filter((project) => !project.hidden).map((project) => project.id);
        });
      },
      setLastUsedExternalAppId: (organizationId, lastUsedExternalAppId) => {
        set((state) => {
          state.lastUsedExternalAppId = lastUsedExternalAppId;

          const normalizedOrganizationId = organizationId.trim();
          if (!normalizedOrganizationId) {
            return;
          }

          state.organizationPreferencesById ??= {};
          state.organizationPreferencesById[normalizedOrganizationId] ??= {};
          state.organizationPreferencesById[normalizedOrganizationId].lastUsedExternalAppId = lastUsedExternalAppId;
        });
      },
    })),
    {
      name: "yishan-project-store",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        lastUsedExternalAppId: state.lastUsedExternalAppId,
        organizationPreferencesById: state.organizationPreferencesById,
      }),
      merge: mergeProjectStorePersistence,
    },
  ),
);
