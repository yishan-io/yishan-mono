import { Box, Divider, Menu, MenuItem, Tooltip, Typography } from "@mui/material";
import { HoverOutlineButton } from "@renderer/ui/common/HoverOutlineButton";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPlay } from "react-icons/lu";
import { useSelectedWorkspace } from "../../hooks/useSelectedWorkspace";
import { AddCommandDialog } from "./AddCommandDialog";

type Props = {
  /** Runs a command line in a workspace. */
  onRun: (workspaceId: string, command: string) => void;
};

/** Button and menu that run or add the active project's commands; a folder project has none, so it shows nothing. */
export function CommandsMenu({ onRun }: Props) {
  const { t } = useTranslation();
  const { project, workspaceId, isGit } = useSelectedWorkspace();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const commands = (project?.commands ?? []).filter((item) => item.name.trim() && item.command.trim());
  const close = () => setAnchorEl(null);
  const run = (command: string) => {
    close();
    if (workspaceId) onRun(workspaceId, command);
  };

  if (!project || !isGit) return null;

  return (
    <>
      <Tooltip title={t("project.commands.title")}>
        <span>
          <HoverOutlineButton
            aria-label={t("project.commands.runAria")}
            onClick={(event) => setAnchorEl(event.currentTarget)}
            sx={{ minWidth: 32, px: 0.75 }}
          >
            <LuPlay size={14} />
          </HoverOutlineButton>
        </span>
      </Tooltip>
      <Menu
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={close}
        slotProps={{ paper: { sx: { border: 1, borderColor: "divider" } } }}
      >
        {commands.length === 0 ? (
          <MenuItem disabled>
            <Typography variant="body2" color="textSecondary">
              {t("project.commands.empty")}
            </Typography>
          </MenuItem>
        ) : null}
        {commands.map(({ name, command }) => (
          <MenuItem key={`${name}:${command}`} onClick={() => run(command)}>
            <Box component="span" sx={{ display: "inline-flex", mr: 1, color: "text.secondary" }}>
              <LuPlay size={14} />
            </Box>
            <Typography variant="body2" noWrap sx={{ maxWidth: 280 }}>
              {name}
            </Typography>
          </MenuItem>
        ))}
        <Divider />
        <MenuItem
          sx={{ color: "text.secondary" }}
          onClick={() => {
            close();
            setIsAdding(true);
          }}
        >
          <Typography variant="body2">{t("project.commands.add")}</Typography>
        </MenuItem>
      </Menu>
      {isAdding ? <AddCommandDialog project={project} onClose={() => setIsAdding(false)} /> : null}
    </>
  );
}
