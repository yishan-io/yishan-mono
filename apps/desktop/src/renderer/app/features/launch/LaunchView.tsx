import { agentSessionStore } from "@renderer/domains/agent";
import { createNewWhiteboard, fileTreeStore } from "@renderer/domains/files";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { openTabWithContentSeed } from "@renderer/domains/workbench";
import { useWorkspace, workspaceCreateProgressStore } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { useTranslation } from "react-i18next";
import { LuGlobe, LuPencil, LuSearch, LuSparkles, LuSquareTerminal } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../shortcuts/shortcutDisplay";
import { type LaunchAction, LaunchActionsPanel } from "./LaunchActionsPanel";
import { LaunchPreparingWorkspace } from "./LaunchPreparingWorkspace";

export type LaunchViewProps = {
  workspaceId: string;
};

/** Renders quick actions when no tab is open in the selected workspace. */
export function LaunchView({ workspaceId }: LaunchViewProps) {
  const { t } = useTranslation();
  const workspace = useWorkspace(workspaceId);
  const workspaceCreateProgress = workspaceCreateProgressStore((state) => state.progressByWorkspaceId[workspaceId]);
  const platform = getRendererPlatform();
  const isPreparingWorkspace = workspace?.status === "provisioning" && Boolean(workspaceCreateProgress);

  const launchActions: LaunchAction[] = [
    {
      id: "agent-chat",
      label: t("launch.actions.openAgentChat"),
      shortcutLabel: getShortcutDisplayLabelById("open-agent-chat", platform),
      icon: <LuSparkles size={16} />,
      onClick: () => {
        agentSessionStore
          .getState()
          .open({ workspaceId, title: t("agentChat.title"), cwd: workspace?.worktreePath ?? "" });
      },
    },
    {
      id: "whiteboard",
      label: t("launch.actions.openWhiteboard"),
      shortcutLabel: getShortcutDisplayLabelById("open-whiteboard", platform),
      icon: <LuPencil size={16} />,
      onClick: () => {
        void createNewWhiteboard(workspaceId);
      },
    },
    {
      id: "browser",
      label: t("launch.actions.openBrowser"),
      shortcutLabel: getShortcutDisplayLabelById("open-browser", platform),
      icon: <LuGlobe size={16} />,
      onClick: () => openTabWithContentSeed({ workspaceId, kind: "browser", url: "" }),
    },
    {
      id: "terminal",
      label: t("launch.actions.openTerminal"),
      shortcutLabel: getShortcutDisplayLabelById("open-terminal", platform),
      icon: <LuSquareTerminal size={16} />,
      onClick: () => {
        terminalSessionStore.getState().open({ workspaceId, title: t("terminal.title") });
      },
    },
    {
      id: "search-files",
      label: t("launch.actions.searchFiles"),
      shortcutLabel: getShortcutDisplayLabelById("open-file-search", platform),
      icon: <LuSearch size={16} />,
      onClick: () => fileTreeStore.getState().requestFileSearch(),
    },
  ];

  if (isPreparingWorkspace && workspaceCreateProgress) {
    return <LaunchPreparingWorkspace progress={workspaceCreateProgress} />;
  }

  return (
    <LaunchActionsPanel
      workspaceId={workspaceId}
      workspacePath={workspace?.worktreePath}
      launchActions={launchActions}
    />
  );
}
