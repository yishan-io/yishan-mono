import { Box, Button, ListItemText, Menu, MenuItem } from "@mui/material";
import { MenuCheck } from "@renderer/ui/common/MenuCheck";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { type MouseEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown, LuShield } from "react-icons/lu";
import { getAgentChatBackend } from "../../../runtime/agentChatBackend";
import { CLAUDE_PERMISSION_MODES } from "../../../runtime/claudeCommands";
import { agentChatStore } from "../../../state/agentChatStore";

/** Whether the chat offers the mode; another one (set outside Yishan) shows as its own name. */
function isOfferedMode(mode: string): boolean {
  return (CLAUDE_PERMISSION_MODES as readonly string[]).includes(mode);
}

/**
 * Shows a Claude Code chat's permission mode and switches it. Only Claude
 * chats have a mode, so the control renders nothing for the Yishan agent.
 */
export function PermissionModeControl({ tabId }: { tabId: string }) {
  const { t } = useTranslation();
  const sessionId = agentChatStore((state) => state.sessionsByTabId[tabId]?.sessionId ?? null);
  const mode = agentChatStore((state) => state.sessionsByTabId[tabId]?.permissionMode ?? null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  if (!mode) {
    return null;
  }

  const label = isOfferedMode(mode) ? t(`agentChat.permissionMode.modes.${mode}`) : mode;
  const accessibleLabel = t("agentChat.permissionMode.current", { mode: label });
  const select = async (next: string) => {
    setMenuAnchor(null);
    if (!sessionId || next === mode) return;
    try {
      await getAgentChatBackend(tabId).setPermissionMode(sessionId, next);
    } catch (error) {
      agentChatStore.getState().setTurnError(tabId, getErrorMessage(error));
    }
  };

  return (
    <>
      <Button
        variant="text"
        size="small"
        aria-label={accessibleLabel}
        aria-haspopup="menu"
        title={accessibleLabel}
        onClick={(event: MouseEvent<HTMLElement>) => setMenuAnchor(event.currentTarget)}
        // Hover fill with room around the text; the negative margin keeps the text in line.
        sx={{ minWidth: 24, minHeight: 24, px: 0.75, py: 0.25, mx: -0.75, borderRadius: 1, color: "text.secondary" }}
      >
        <Box aria-hidden="true" sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
          <LuShield size={12} />
          <Box component="span" sx={{ fontSize: 12, lineHeight: 1.5 }}>
            {label}
          </Box>
          <LuChevronDown size={12} />
        </Box>
      </Button>
      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        aria-label={t("agentChat.permissionMode.options")}
      >
        {CLAUDE_PERMISSION_MODES.map((option) => {
          const isActive = option === mode;
          return (
            <MenuItem
              key={option}
              selected={isActive}
              role="menuitemradio"
              aria-checked={isActive}
              onClick={() => void select(option)}
            >
              <MenuCheck checked={isActive} />
              <ListItemText
                primary={t(`agentChat.permissionMode.modes.${option}`)}
                secondary={t(`agentChat.permissionMode.descriptions.${option}`)}
              />
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
}
