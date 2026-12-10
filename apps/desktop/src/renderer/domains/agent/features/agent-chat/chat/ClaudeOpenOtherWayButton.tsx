import { useDisplayPreference } from "@renderer/domains/preferences";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import type { ClaudeOpenIn } from "@yishan-io/core";
import { useTranslation } from "react-i18next";
import { LuMessageCircle, LuSquareTerminal } from "react-icons/lu";
import { claudePreference } from "../../../queries/claudePreference";

/**
 * On a Claude Code history row: opens the session the other way than the user's setting, in a terminal when
 * Claude opens as a chat, else as a chat. The row itself opens it as set.
 */
export function ClaudeOpenOtherWayButton({ onOpen }: { onOpen: (openIn: ClaudeOpenIn) => void }) {
  const { t } = useTranslation();
  const other: ClaudeOpenIn = useDisplayPreference(claudePreference).openIn === "chat" ? "terminal" : "chat";
  return (
    <TooltipIconButton
      label={other === "terminal" ? t("agentChat.claude.openInTerminal") : t("agentChat.claude.openAsChat")}
      size="small"
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(other);
      }}
    >
      {other === "terminal" ? <LuSquareTerminal size={14} /> : <LuMessageCircle size={14} />}
    </TooltipIconButton>
  );
}
