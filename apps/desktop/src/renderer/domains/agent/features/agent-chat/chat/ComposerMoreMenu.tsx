import { ListItemIcon, ListItemText, Menu, MenuItem } from "@mui/material";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuEllipsis, LuSquareTerminal } from "react-icons/lu";
import { isAgentSessionBusy } from "../../../chat/types";
import { openClaudeChatInTerminal } from "../../../openClaudeCode";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";

/**
 * The composer's rarer actions behind a faint ⋯: continuing a Claude Code chat in a terminal tab (`claude --resume`).
 * Renders nothing for the Yishan agent; the move waits while a turn runs, since moving stops the chat's process.
 */
export function ComposerMoreMenu({ tabId }: { tabId: string }) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const isClaude = agentSessionStore((state) => state.sessions[tabId]?.agent === "claude");
  const sessionState = agentChatStore((state) => state.sessionsByTabId[tabId]?.state ?? "starting");
  if (!isClaude) {
    return null;
  }

  return (
    <>
      <TooltipIconButton
        label={t("agentChat.composer.more")}
        size="small"
        aria-haspopup="menu"
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{ color: "text.secondary" }}
      >
        <LuEllipsis size={16} />
      </TooltipIconButton>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        transformOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <MenuItem
          disabled={sessionState === "starting" || isAgentSessionBusy(sessionState)}
          onClick={() => {
            setAnchorEl(null);
            void openClaudeChatInTerminal(tabId);
          }}
        >
          <ListItemIcon>
            <LuSquareTerminal size={16} />
          </ListItemIcon>
          <ListItemText>{t("agentChat.claude.openInTerminal")}</ListItemText>
        </MenuItem>
      </Menu>
    </>
  );
}
