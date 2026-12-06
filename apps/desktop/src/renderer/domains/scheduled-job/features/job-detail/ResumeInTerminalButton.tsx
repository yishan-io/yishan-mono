import { Button } from "@mui/material";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { workspaceStore } from "@renderer/domains/workspace";
import { useTranslation } from "react-i18next";
import { LuSquareTerminal } from "react-icons/lu";

type Props = {
  /** The Claude Code session the run kept. */
  sessionId: string;
  /** The project's primary workspace, where the run ran: Claude Code finds its sessions by directory. */
  workspaceId: string;
  projectId: string;
  title: string;
};

/** Continues a Claude Code run's session in a terminal of the workspace it ran in, and goes there. */
export function ResumeInTerminalButton({ sessionId, workspaceId, projectId, title }: Props) {
  const { t } = useTranslation();
  const resume = () => {
    terminalSessionStore
      .getState()
      .open({ workspaceId, title, launchCommand: `claude --resume ${sessionId}`, agentKind: "claude" });
    workspaceStore.getState().activateWorkspace({ workspaceId, projectId });
  };

  return (
    <Button size="small" variant="outlined" startIcon={<LuSquareTerminal size={14} />} onClick={resume}>
      {t("scheduledJob.runs.resumeInTerminal")}
    </Button>
  );
}
