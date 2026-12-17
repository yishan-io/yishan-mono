import { Box, Divider, IconButton, ListSubheader, Menu, MenuItem } from "@mui/material";
import { agentSessionStore, openClaudeCode } from "@renderer/domains/agent";
import { openBrowser } from "@renderer/domains/browser";
import { createNewWhiteboard } from "@renderer/domains/files";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { AddCommandDialog, useProjectCommands, useWorkspace } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { AgentIcon } from "@renderer/ui/agent/AgentIcon";
import { YishanMark } from "@renderer/ui/agent/YishanMark";
import { Kbd } from "@renderer/ui/common/Kbd";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuGlobe, LuPencil, LuPlay, LuPlus, LuSquareTerminal } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../../shortcuts/shortcutDisplay";

/** Opens a new chat, whiteboard, terminal or browser page in the workspace, or runs a project command in a terminal. */
export function CreateTabButton({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation();
  const cwd = useWorkspace(workspaceId)?.localPath ?? "";
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [isAddingCommand, setIsAddingCommand] = useState(false);
  const projectCommands = useProjectCommands(workspaceId);
  const platform = getRendererPlatform();

  const options = [
    {
      shortcutId: "open-agent-chat",
      label: t("agentChat.title"),
      icon: <YishanMark size={14} />,
      open: () => agentSessionStore.getState().open({ workspaceId, title: t("agentChat.title"), cwd }),
    },
    {
      shortcutId: "open-claude-chat",
      label: t("tabs.createMenu.claudeCode"),
      icon: <AgentIcon agentKind="claude" context="tabMenu" decorative mono />,
      // A chat or a terminal, as the user set in Settings → Agent CLIs.
      open: () => void openClaudeCode({ workspaceId, title: t("agentChat.claude.title"), cwd }),
    },
    {
      shortcutId: "open-whiteboard",
      label: t("tabs.createMenu.whiteboard"),
      icon: <LuPencil size={14} />,
      open: () => void createNewWhiteboard(workspaceId),
    },
    {
      shortcutId: "open-terminal",
      label: t("terminal.title"),
      icon: <LuSquareTerminal size={14} />,
      open: () => terminalSessionStore.getState().open({ workspaceId, title: t("terminal.title") }),
    },
    {
      shortcutId: "open-browser",
      label: t("tabs.createMenu.browser"),
      icon: <LuGlobe size={14} />,
      open: () => openBrowser({ workspaceId }),
    },
  ];

  return (
    <>
      <IconButton
        aria-label={t("tabs.new")}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{ flexShrink: 0, alignSelf: "center" }}
      >
        <LuPlus size={16} />
      </IconButton>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        slotProps={{ paper: { sx: { minWidth: 220 } } }}
      >
        {options.map((option) => {
          const shortcut = getShortcutDisplayLabelById(option.shortcutId, platform);
          return (
            <MenuItem
              key={option.shortcutId}
              aria-label={`${t("tabs.createMenu.label")}: ${option.label}`}
              onClick={() => {
                option.open();
                setAnchorEl(null);
              }}
              sx={{ gap: 1 }}
            >
              {option.icon}
              <Box component="span" sx={{ flex: 1 }}>
                {option.label}
              </Box>
              {shortcut ? <Kbd>{shortcut}</Kbd> : null}
            </MenuItem>
          );
        })}
        {projectCommands
          ? [
              <Divider key="run-divider" />,
              <ListSubheader
                key="run-header"
                sx={{ typography: "caption", lineHeight: "28px", color: "text.secondary", bgcolor: "transparent" }}
              >
                {t("tabs.createMenu.run")}
              </ListSubheader>,
              ...projectCommands.commands.map(({ name, command }) => (
                <MenuItem
                  key={`run:${name}:${command}`}
                  onClick={() => {
                    terminalSessionStore
                      .getState()
                      .open({ workspaceId, title: t("terminal.title"), launchCommand: command });
                    setAnchorEl(null);
                  }}
                  sx={{ gap: 1 }}
                >
                  <LuPlay size={14} />
                  <Box component="span" sx={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>
                    {name}
                  </Box>
                </MenuItem>
              )),
              <MenuItem
                key="run-add"
                onClick={() => {
                  setAnchorEl(null);
                  setIsAddingCommand(true);
                }}
                sx={{ color: "text.secondary" }}
              >
                {t("project.commands.add")}
              </MenuItem>,
            ]
          : null}
      </Menu>
      {isAddingCommand && projectCommands ? (
        <AddCommandDialog project={projectCommands.project} onClose={() => setIsAddingCommand(false)} />
      ) : null}
    </>
  );
}
