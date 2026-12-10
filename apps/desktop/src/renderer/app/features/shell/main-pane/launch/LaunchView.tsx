import { agentSessionStore, openClaudeCode } from "@renderer/domains/agent";
import { openBrowser } from "@renderer/domains/browser";
import { createNewWhiteboard, quickOpenStore } from "@renderer/domains/files";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { useWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { AgentIcon } from "@renderer/ui/agent/AgentIcon";
import { useTranslation } from "react-i18next";
import { LuGlobe, LuPencil, LuSearch, LuSparkles, LuSquareTerminal } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../../../shortcuts/shortcutDisplay";
import { type LaunchAction, LaunchActions } from "./LaunchActions";
import { PreparingWorkspace } from "./PreparingWorkspace";

export type LaunchViewProps = {
  workspaceId: string;
};

/** Renders quick actions when no tab is open in the selected workspace. */
export function LaunchView({ workspaceId }: LaunchViewProps) {
  const { t } = useTranslation();
  const workspace = useWorkspace(workspaceId);
  const createSteps = workspaceStore((state) => state.createStepsByWorkspaceId[workspaceId]);
  const platform = getRendererPlatform();

  const launchActions: LaunchAction[] = [
    {
      id: "agent-chat",
      label: t("launch.actions.openAgentChat"),
      shortcutLabel: getShortcutDisplayLabelById("open-agent-chat", platform),
      icon: <LuSparkles size={16} />,
      onClick: () => {
        agentSessionStore
          .getState()
          .open({ workspaceId, title: t("agentChat.title"), cwd: workspace?.localPath ?? "" });
      },
    },
    {
      id: "claude-code",
      label: t("launch.actions.openClaudeCode"),
      shortcutLabel: getShortcutDisplayLabelById("open-claude-chat", platform),
      icon: <AgentIcon agentKind="claude" context="tabMenu" decorative mono />,
      // A chat or a terminal, as the user set in Settings → Agent CLIs.
      onClick: () => {
        void openClaudeCode({ workspaceId, title: t("agentChat.claude.title"), cwd: workspace?.localPath ?? "" });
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
      onClick: () => openBrowser({ workspaceId }),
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
      onClick: () => quickOpenStore.getState().open(),
    },
  ];

  if (workspace?.status === "provisioning" && createSteps) {
    return <PreparingWorkspace steps={createSteps} />;
  }

  return <LaunchActions workspaceId={workspaceId} workspacePath={workspace?.localPath} launchActions={launchActions} />;
}
