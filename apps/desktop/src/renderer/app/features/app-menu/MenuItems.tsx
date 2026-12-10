import { Box, Button, Divider, Typography } from "@mui/material";
import { Kbd } from "@renderer/ui/common/Kbd";
import { LuBookOpen, LuKeyboard, LuLogOut, LuMail, LuSettings, LuWrench } from "react-icons/lu";
import { useNavigate } from "react-router-dom";
import { menuItemButtonSx } from "./styles";

const menuItemLabelRowSx = {
  width: "100%",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 1,
} as const;

export interface AppMenuMainMenuSectionProps {
  settingsShortcutLabel: string;
  keybindingsShortcutLabel: string | null;
  translate: (key: string) => string;
  onNavigateToSettings: () => void;
  onOpenDocumentation: () => void;
  onNavigateToKeybindings: () => void;
  onContactSupport: () => void;
  /** Signs out of the cloud account; left out when no one is signed in. */
  onLogout?: () => void;
}

/** Renders primary app menu actions and routes. */
export function MenuItems({
  settingsShortcutLabel,
  keybindingsShortcutLabel,
  translate,
  onNavigateToSettings,
  onOpenDocumentation,
  onNavigateToKeybindings,
  onContactSupport,
  onLogout,
}: AppMenuMainMenuSectionProps) {
  // Navigating closes the menu (see useAppMenu).
  const navigate = useNavigate();
  return (
    <Box>
      <Button
        size="small"
        fullWidth
        startIcon={<LuSettings size={14} />}
        sx={menuItemButtonSx}
        onClick={onNavigateToSettings}
      >
        <Box component="span" sx={menuItemLabelRowSx}>
          <Typography component="span" variant="body2">
            {translate("org.menu.settings")}
          </Typography>
          <Kbd>{settingsShortcutLabel}</Kbd>
        </Box>
      </Button>
      <Divider />
      <Button
        size="small"
        fullWidth
        startIcon={<LuBookOpen size={14} />}
        sx={menuItemButtonSx}
        onClick={onOpenDocumentation}
      >
        {translate("org.menu.documentation")}
      </Button>
      <Button
        size="small"
        fullWidth
        startIcon={<LuKeyboard size={14} />}
        sx={menuItemButtonSx}
        onClick={onNavigateToKeybindings}
      >
        <Box component="span" sx={menuItemLabelRowSx}>
          <Typography component="span" variant="body2">
            {translate("org.menu.shortcutMap")}
          </Typography>
          {keybindingsShortcutLabel ? <Kbd>{keybindingsShortcutLabel}</Kbd> : null}
        </Box>
      </Button>
      <Button
        size="small"
        fullWidth
        startIcon={<LuWrench size={14} />}
        sx={menuItemButtonSx}
        onClick={() => navigate("/setup")}
      >
        {translate("org.menu.toolSetup")}
      </Button>
      <Button size="small" fullWidth startIcon={<LuMail size={14} />} sx={menuItemButtonSx} onClick={onContactSupport}>
        {translate("org.menu.contactUs")}
      </Button>
      {onLogout ? (
        <>
          <Divider />
          <Button size="small" fullWidth startIcon={<LuLogOut size={14} />} sx={menuItemButtonSx} onClick={onLogout}>
            {translate("org.menu.logout")}
          </Button>
        </>
      ) : null}
    </Box>
  );
}
