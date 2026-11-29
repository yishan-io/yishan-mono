/**
 * Shrink-only debt for architecture.test.ts, recorded when the rules were
 * first enforced. Never add an entry: fix the cycle or split the file. The
 * test also fails when a listed entry no longer occurs, so remove it in the
 * change that fixes it.
 */

/**
 * Top-level units (a Domain, or a root directory such as api/ or shortcuts/)
 * that import each other, counting static and dynamic imports. Fixes are
 * listed in the desktop cleanup inventory (structure decisions 3 and 4), for
 * example a Workbench tab registry instead of tabCommands importing agent,
 * files and git.
 */
export const DOMAIN_CYCLE_DEBT: readonly string[] = [
  "api <-> domains/session",
  "domains/agent <-> domains/settings",
  "domains/agent <-> domains/terminal",
  "domains/agent <-> domains/workbench",
  "domains/agent <-> domains/workspace",
  "domains/files <-> domains/git",
  "domains/files <-> domains/project",
  "domains/files <-> domains/workbench",
  "domains/files <-> domains/workspace",
  "domains/files <-> shortcuts",
  "domains/git <-> domains/project",
  "domains/git <-> domains/workbench",
  "domains/git <-> domains/workspace",
  "domains/organization <-> domains/session",
  "domains/project <-> domains/workspace",
  "domains/workbench <-> shortcuts",
];

/** Files over the limit: 300 lines for .tsx, 500 lines for other files. */
export const OVERSIZED_FILE_DEBT: readonly string[] = [
  "app/features/main-workspace-shell/LeftPaneView.tsx",
  "app/features/project-workspace-navigator/WorkspaceNavigatorView.tsx",
  "app/features/title-bar/MainPaneTitleBarView.tsx",
  "app/features/title-bar/mainPaneTitleBarMenus.tsx",
  "domains/agent/features/agent-chat/transcript/AgentMessageList.tsx",
  "domains/agent/features/agent-definitions/AgentDefinitionDialogs.tsx",
  "domains/agent/features/agent-definitions/ExtensionsSettingsView.tsx",
  "domains/agent/features/agent-memory/MemorySettingsView.tsx",
  "domains/agent/features/select-model/ModelPickerMenu.tsx",
  "domains/files/features/file-editor/vditor/VditorFileEditor.tsx",
  "domains/files/features/file-manager/FileManagerView.tsx",
  "domains/files/features/file-manager/treeRefreshFixtures.tsx",
  "domains/local-task/features/task-hub/CreateLocalTaskDialog.tsx",
  "domains/local-task/features/task-hub/TaskHubView.tsx",
  "domains/local-task/features/workspace-tasks/WorkspaceTaskMetadataSidebar.tsx",
  "domains/local-task/features/workspace-tasks/WorkspaceTasksView.tsx",
  "domains/notification/features/configure-notifications/NotificationSettingsView.tsx",
  "domains/overview/features/overview-dashboard/WorkspaceInsightsView.tsx",
  "domains/project/features/create-project/CreateProjectFormView.tsx",
  "domains/settings/features/settings-shell/ThemePreferencePicker.tsx",
  "domains/workbench/features/workspace-tabs/WorkspaceSplitPaneView.tsx",
  "domains/workbench/features/workspace-tabs/pane/TabBar.tsx",
  "domains/workbench/features/workspace-tabs/pane/TabBarMenus.tsx",
  "domains/workspace/features/create-workspace/BranchDropdown.tsx",
];

/**
 * Files that build react-query keys as literal arrays instead of using a
 * Domain queries/ key factory. Each goes away as its data migrates.
 */
export const QUERY_KEY_LITERAL_DEBT: readonly string[] = [
  "app/routes/OnboardOrgView.tsx",
  "app/runtime/sessionBootstrap.ts",
  "domains/scheduled-job/features/scheduled-job-detail/ScheduledJobRunsSidebar.tsx",
];
