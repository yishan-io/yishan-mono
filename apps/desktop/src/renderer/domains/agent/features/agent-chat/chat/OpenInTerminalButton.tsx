import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { useTranslation } from "react-i18next";
import { LuSquareTerminal } from "react-icons/lu";
import { isAgentSessionBusy } from "../../../chat/types";
import { openClaudeChatInTerminal } from "../../../openClaudeCode";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";

/**
 * Continues a Claude Code chat in a terminal tab (`claude --resume`), as an icon beside the send button. Renders
 * nothing for the Yishan agent; waits while a turn runs, since moving stops the chat's process.
 */
export function OpenInTerminalButton({ tabId }: { tabId: string }) {
  const { t } = useTranslation();
  const isClaude = agentSessionStore((state) => state.sessions[tabId]?.agent === "claude");
  const sessionState = agentChatStore((state) => state.sessionsByTabId[tabId]?.state ?? "starting");
  if (!isClaude) {
    return null;
  }

  return (
    <TooltipIconButton
      label={t("agentChat.claude.openInTerminal")}
      size="small"
      disabled={sessionState === "starting" || isAgentSessionBusy(sessionState)}
      onClick={() => void openClaudeChatInTerminal(tabId)}
      sx={{ color: "text.secondary" }}
    >
      <LuSquareTerminal size={16} />
    </TooltipIconButton>
  );
}
